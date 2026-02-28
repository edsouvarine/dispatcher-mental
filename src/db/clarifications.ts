import { getDb } from './init.js';

export interface PendingClarification {
  id: number;
  user_id: string;
  question: string;
  options: string[] | null;
  fragment_id: number | null;
  resolved_at: string | null;
  created_at: string;
}

export function saveClarification(params: {
  userId: string;
  question: string;
  options?: string[];
  fragmentId?: number;
}): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO pending_clarifications (user_id, question, options, fragment_id)
    VALUES (?, ?, ?, ?)
  `).run(
    params.userId,
    params.question,
    params.options ? JSON.stringify(params.options) : null,
    params.fragmentId ?? null
  );
  return result.lastInsertRowid as number;
}

export function resolveClarification(userId: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE pending_clarifications
    SET resolved_at = CURRENT_TIMESTAMP
    WHERE user_id = ? AND resolved_at IS NULL
  `).run(userId);
}

export function getPendingClarification(userId: string): PendingClarification | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT * FROM pending_clarifications
    WHERE user_id = ? AND resolved_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `).get(userId) as any;

  if (!row) return null;

  return {
    ...row,
    options: row.options ? JSON.parse(row.options) : null,
  };
}
