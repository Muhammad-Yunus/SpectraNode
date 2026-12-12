import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { count } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { projects } from './schema.ts';
import { DEFAULT_GRAPH_CONFIG } from '../data/defaultGraph.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = resolveDatabasePath();

function resolveDatabasePath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (!configured) {
    return path.resolve(DATA_DIR, 'spectranode.db');
  }
  const resolved = path.resolve(DATA_DIR, path.basename(configured));
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    return path.resolve(DATA_DIR, 'spectranode.db');
  }
  return resolved;
}

fs.mkdirSync(DATA_DIR, { recursive: true });

export const sqlite = new Database(DB_FILE);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema: { projects } });

/**
 * Automatically creates SQLite schema if missing on server start,
 * and seeds the initial RTL-SDR V3 FM project if the table is empty.
 */
export function ensureDatabaseSchema(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      graph_json TEXT NOT NULL,
      bookmarks_json TEXT NOT NULL DEFAULT '[]',
      zoom REAL NOT NULL DEFAULT 1,
      pan_x REAL NOT NULL DEFAULT 0,
      pan_y REAL NOT NULL DEFAULT 0,
      fft_smoothing REAL NOT NULL DEFAULT 0.58,
      waterfall_palette TEXT NOT NULL DEFAULT 'viridis',
      ppm_correction INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at DESC);
  `);

  const cols = sqlite.prepare(`PRAGMA table_info(projects)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'bookmarks_json')) {
    sqlite.exec(`ALTER TABLE projects ADD COLUMN bookmarks_json TEXT NOT NULL DEFAULT '[]'`);
  }

  const [{ total }] = db.select({ total: count() }).from(projects).all();
  if (total === 0) {
    const now = Date.now();
    db.insert(projects)
      .values({
        id: `proj_${crypto.randomBytes(6).toString('hex')}`,
        name: 'WBFM 104.3 MHz Broadcast',
        description: 'Default RTL-SDR Blog V3 wideband FM stereo + 57 kHz RDS pipeline',
        graphJson: JSON.stringify(DEFAULT_GRAPH_CONFIG),
        bookmarksJson: '[]',
        zoom: 1,
        panX: 0,
        panY: 0,
        fftSmoothing: 0.58,
        waterfallPalette: 'viridis',
        ppmCorrection: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
}
