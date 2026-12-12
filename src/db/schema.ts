import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  graphJson: text('graph_json').notNull(),
  bookmarksJson: text('bookmarks_json').notNull().default('[]'),
  zoom: real('zoom').notNull().default(1),
  panX: real('pan_x').notNull().default(0),
  panY: real('pan_y').notNull().default(0),
  fftSmoothing: real('fft_smoothing').notNull().default(0.58),
  waterfallPalette: text('waterfall_palette').notNull().default('viridis'),
  ppmCorrection: integer('ppm_correction').notNull().default(0),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;
