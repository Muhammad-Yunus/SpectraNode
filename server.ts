import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { count, desc, eq } from 'drizzle-orm';
import { db, ensureDatabaseSchema, sqlite } from './src/db/index.ts';
import { projects } from './src/db/schema.ts';
import type { ProjectRow } from './src/db/schema.ts';
import { createProjectTemplateGraph, DEFAULT_GRAPH_CONFIG } from './src/data/defaultGraph.ts';
import type {
  DspGraphConfig,
  DspProject,
  FrequencyBookmark,
  ProjectTemplateId,
} from './src/types/dsp.ts';

const PROJECT_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const VALID_TEMPLATES = new Set<ProjectTemplateId>([
  'wbfm_rds',
  'nfm_squelch',
  'airband_am',
  'fft_monitor',
  'noaa_apt',
  'ais_map',
  'adsb_map',
]);

function sanitizeBookmarks(input: unknown): FrequencyBookmark[] {
  if (!Array.isArray(input)) return [];
  const validMods = new Set(['WBFM', 'NFM', 'AM', 'SAM', 'SSB']);
  const out: FrequencyBookmark[] = [];
  for (const item of input.slice(0, 128)) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (typeof b.freqHz !== 'number' || !Number.isFinite(b.freqHz)) continue;
    out.push({
      id: typeof b.id === 'string' && b.id.trim() ? b.id.slice(0, 48) : `bm_${crypto.randomBytes(4).toString('hex')}`,
      label: typeof b.label === 'string' && b.label.trim() ? b.label.trim().slice(0, 60) : `${(b.freqHz / 1e6).toFixed(3)} MHz`,
      freqHz: Math.max(100000, Math.min(1766000000, Math.round(b.freqHz))),
      modulation: typeof b.modulation === 'string' && validMods.has(b.modulation)
        ? (b.modulation as FrequencyBookmark['modulation'])
        : 'WBFM',
      bandwidthHz:
        typeof b.bandwidthHz === 'number' && Number.isFinite(b.bandwidthHz)
          ? Math.max(2400, Math.min(300000, Math.round(b.bandwidthHz)))
          : 150000,
      notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 120) : undefined,
    });
  }
  return out;
}

function serializeProject(row: ProjectRow): DspProject {
  let graph: DspGraphConfig;
  try {
    graph = JSON.parse(row.graphJson) as DspGraphConfig;
  } catch {
    graph = JSON.parse(JSON.stringify(DEFAULT_GRAPH_CONFIG)) as DspGraphConfig;
  }
  let bookmarks: FrequencyBookmark[] = [];
  try {
    bookmarks = sanitizeBookmarks(JSON.parse(row.bookmarksJson || '[]'));
  } catch {
    bookmarks = [];
  }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    graph,
    bookmarks,
    zoom: row.zoom,
    panX: row.panX,
    panY: row.panY,
    fftSmoothing: row.fftSmoothing,
    waterfallPalette: row.waterfallPalette === 'plasma' ? 'plasma' : 'viridis',
    ppmCorrection: row.ppmCorrection,
    isActive: Boolean(row.isActive),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function isValidGraphPayload(value: unknown): value is DspGraphConfig {
  if (!value || typeof value !== 'object') return false;
  const g = value as Record<string, unknown>;
  return (
    typeof g.centerFreqHz === 'number' &&
    Number.isFinite(g.centerFreqHz) &&
    typeof g.sampleRateHz === 'number' &&
    Number.isFinite(g.sampleRateHz) &&
    typeof g.bandwidthHz === 'number' &&
    Number.isFinite(g.bandwidthHz) &&
    Array.isArray(g.nodes) &&
    Array.isArray(g.wires)
  );
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

async function startServer() {
  ensureDatabaseSchema();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // List all isolated RTL-SDR DSP workspace projects
  app.get('/api/projects', (_req: Request, res: Response) => {
    const rows = db.select().from(projects).orderBy(desc(projects.updatedAt)).all();
    res.json({ projects: rows.map(serializeProject) });
  });

  // Create a new isolated DSP pipeline project
  app.post('/api/projects', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const name = rawName.slice(0, 80) || 'Untitled SDR Pipeline';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
    const activate = body.activate !== false;

    let graph: DspGraphConfig;
    if (isValidGraphPayload(body.graph)) {
      graph = body.graph;
    } else {
      const tpl =
        typeof body.template === 'string' && VALID_TEMPLATES.has(body.template as ProjectTemplateId)
          ? (body.template as ProjectTemplateId)
          : 'wbfm_rds';
      graph = createProjectTemplateGraph(tpl);
    }

    const now = Date.now();
    const id = `proj_${crypto.randomBytes(6).toString('hex')}`;

    const createTx = sqlite.transaction(() => {
      if (activate) {
        db.update(projects).set({ isActive: false }).run();
      }
      db.insert(projects)
        .values({
          id,
          name,
          description,
          graphJson: JSON.stringify(graph),
          bookmarksJson: JSON.stringify(sanitizeBookmarks(body.bookmarks)),
          zoom: clampFinite(body.zoom, 0.45, 1.6, 1),
          panX: clampFinite(body.panX, -5000, 5000, 0),
          panY: clampFinite(body.panY, -5000, 5000, 0),
          fftSmoothing: clampFinite(body.fftSmoothing, 0, 0.95, 0.58),
          waterfallPalette: body.waterfallPalette === 'plasma' ? 'plasma' : 'viridis',
          ppmCorrection: Math.round(clampFinite(body.ppmCorrection, -200, 200, 0)),
          isActive: activate,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return db.select().from(projects).where(eq(projects.id, id)).get();
    });

    const created = createTx();
    if (!created) {
      res.status(500).json({ error: 'Failed to create project' });
      return;
    }
    res.status(201).json({ project: serializeProject(created) });
  });

  // Update metadata and/or isolated DSP pipeline state of a project
  app.patch('/api/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!PROJECT_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const existing = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates: Partial<typeof projects.$inferInsert> = {
      updatedAt: Date.now(),
    };

    if (typeof body.name === 'string') {
      const trimmed = body.name.trim().slice(0, 80);
      if (!trimmed) {
        res.status(400).json({ error: 'Project name cannot be empty' });
        return;
      }
      updates.name = trimmed;
    }
    if (typeof body.description === 'string') {
      updates.description = body.description.trim().slice(0, 240);
    }
    if (body.graph !== undefined) {
      if (!isValidGraphPayload(body.graph)) {
        res.status(400).json({ error: 'Invalid DSP graph payload' });
        return;
      }
      updates.graphJson = JSON.stringify(body.graph);
    }
    if (body.bookmarks !== undefined) {
      updates.bookmarksJson = JSON.stringify(sanitizeBookmarks(body.bookmarks));
    }
    if (body.zoom !== undefined) {
      updates.zoom = clampFinite(body.zoom, 0.45, 1.6, existing.zoom);
    }
    if (body.panX !== undefined) {
      updates.panX = clampFinite(body.panX, -5000, 5000, existing.panX);
    }
    if (body.panY !== undefined) {
      updates.panY = clampFinite(body.panY, -5000, 5000, existing.panY);
    }
    if (body.fftSmoothing !== undefined) {
      updates.fftSmoothing = clampFinite(body.fftSmoothing, 0, 0.95, existing.fftSmoothing);
    }
    if (body.waterfallPalette === 'viridis' || body.waterfallPalette === 'plasma') {
      updates.waterfallPalette = body.waterfallPalette;
    }
    if (body.ppmCorrection !== undefined) {
      updates.ppmCorrection = Math.round(
        clampFinite(body.ppmCorrection, -200, 200, existing.ppmCorrection)
      );
    }

    db.update(projects).set(updates).where(eq(projects.id, id)).run();
    const updated = db.select().from(projects).where(eq(projects.id, id)).get();
    res.json({ project: serializeProject(updated!) });
  });

  // Switch active isolated project
  app.post('/api/projects/:id/activate', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!PROJECT_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const existing = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const activateTx = sqlite.transaction(() => {
      db.update(projects).set({ isActive: false }).run();
      db.update(projects)
        .set({ isActive: true, updatedAt: Date.now() })
        .where(eq(projects.id, id))
        .run();
      return db.select().from(projects).where(eq(projects.id, id)).get();
    });

    const activated = activateTx();
    res.json({ project: serializeProject(activated!) });
  });

  // Duplicate an existing project into a new isolated pipeline
  app.post('/api/projects/:id/duplicate', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!PROJECT_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const source = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!source) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const now = Date.now();
    const newId = `proj_${crypto.randomBytes(6).toString('hex')}`;
    const copyName = `${source.name} (Copy)`.slice(0, 80);

    const dupTx = sqlite.transaction(() => {
      db.update(projects).set({ isActive: false }).run();
      db.insert(projects)
        .values({
          id: newId,
          name: copyName,
          description: source.description,
          graphJson: source.graphJson,
          bookmarksJson: source.bookmarksJson ?? '[]',
          zoom: source.zoom,
          panX: source.panX,
          panY: source.panY,
          fftSmoothing: source.fftSmoothing,
          waterfallPalette: source.waterfallPalette,
          ppmCorrection: source.ppmCorrection,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return db.select().from(projects).where(eq(projects.id, newId)).get();
    });

    const duplicated = dupTx();
    res.status(201).json({ project: serializeProject(duplicated!) });
  });

  // Delete an isolated project (requires keeping at least 1 project)
  app.delete('/api/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!PROJECT_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const existing = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const [{ total }] = db.select({ total: count() }).from(projects).all();
    if (total <= 1) {
      res.status(400).json({ error: 'Cannot delete the last remaining workspace project' });
      return;
    }

    const deleteTx = sqlite.transaction(() => {
      db.delete(projects).where(eq(projects.id, id)).run();
      if (existing.isActive) {
        const nextRow = db
          .select()
          .from(projects)
          .orderBy(desc(projects.updatedAt))
          .limit(1)
          .get();
        if (nextRow) {
          db.update(projects)
            .set({ isActive: true, updatedAt: Date.now() })
            .where(eq(projects.id, nextRow.id))
            .run();
        }
      }
      return db.select().from(projects).orderBy(desc(projects.updatedAt)).all();
    });

    const remaining = deleteTx();
    res.json({ projects: remaining.map(serializeProject) });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SpectraNode DSP server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
