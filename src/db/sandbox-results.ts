import { getDb } from './init.js';

export function saveSandboxResult(jobId: string, description: string, output: string): void {
  const db = getDb();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT OR REPLACE INTO sandbox_results (id, description, output, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(jobId, description, output.substring(0, 10000), expiresAt);
}

export function getSandboxResult(jobId: string): { description: string; output: string } | null {
  const db = getDb();
  const row = db.prepare(
    `SELECT description, output FROM sandbox_results WHERE id = ? AND expires_at > datetime('now')`
  ).get(jobId) as any;
  if (!row) return null;
  return { description: row.description, output: row.output };
}
