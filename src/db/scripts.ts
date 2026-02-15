import { getDb } from './init.js';

export interface Script {
  id: number;
  name: string;
  language: 'python' | 'javascript';
  code: string;
  description: string;
  last_run: string | null;
  run_count: number;
  created_at: string;
}

export interface ScriptInput {
  name: string;
  language: 'python' | 'javascript';
  code: string;
  description: string;
}

export function saveScript({ name, language, code, description }: ScriptInput): number {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO scripts (name, language, code, description)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET 
      code = excluded.code,
      description = excluded.description,
      language = excluded.language
    RETURNING id
  `);
  const result = stmt.get(name, language, code, description) as { id: number };
  return result.id;
}

export function getScript(name: string): Script | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM scripts WHERE name = ?').get(name) as Script | undefined;
}

export function listScripts(): Pick<Script, 'name' | 'description' | 'language' | 'last_run' | 'run_count'>[] {
  const db = getDb();
  return db.prepare(
    'SELECT name, description, language, last_run, run_count FROM scripts ORDER BY run_count DESC'
  ).all() as Pick<Script, 'name' | 'description' | 'language' | 'last_run' | 'run_count'>[];
}

export function updateScriptStats(name: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE scripts 
    SET last_run = CURRENT_TIMESTAMP, run_count = run_count + 1 
    WHERE name = ?
  `).run(name);
}

export function deleteScript(name: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM scripts WHERE name = ?').run(name);
  return result.changes > 0;
}
