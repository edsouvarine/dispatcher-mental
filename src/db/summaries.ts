import { getDb } from './init.js';

export interface Summary {
  id: number;
  type: 'daily' | 'weekly' | 'monthly';
  period_start: string;
  period_end: string;
  content: string;
  fragment_count: number;
  projects_mentioned: string;
  created_at: string;
}

export interface SummaryInput {
  type: 'daily' | 'weekly' | 'monthly';
  periodStart: string;
  periodEnd: string;
  content: string;
  fragmentCount: number;
  projectsMentioned: string[];
}

export function saveSummary({ type, periodStart, periodEnd, content, fragmentCount, projectsMentioned }: SummaryInput): number {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO summaries (type, period_start, period_end, content, fragment_count, projects_mentioned)
    VALUES (?, ?, ?, ?, ?, ?)
    RETURNING id
  `);
  const result = stmt.get(type, periodStart, periodEnd, content, fragmentCount, JSON.stringify(projectsMentioned || [])) as { id: number };
  return result.id;
}

export function getSummaries(type: 'daily' | 'weekly' | 'monthly', limit = 7): Summary[] {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = ?
    ORDER BY period_start DESC
    LIMIT ?
  `);
  return stmt.all(type, limit) as Summary[];
}

export function getSummaryForPeriod(type: 'daily' | 'weekly' | 'monthly', periodStart: string): Summary | undefined {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = ? AND period_start = ?
  `);
  return stmt.get(type, periodStart) as Summary | undefined;
}

export function getDailySummariesForWeek(weekStart: string): Summary[] {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = 'daily'
    AND period_start >= ?
    AND period_start < date(?, '+7 days')
    ORDER BY period_start ASC
  `);
  return stmt.all(weekStart, weekStart) as Summary[];
}

export function getDailySummariesForMonth(year: number, month: number): Summary[] {
  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  const db = getDb();
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = 'daily'
    AND period_start LIKE ?
    ORDER BY period_start ASC
  `);
  return stmt.all(`${monthStr}%`) as Summary[];
}

export function deleteSummary(id: number): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM summaries WHERE id = ?').run(id);
  return result.changes > 0;
}
