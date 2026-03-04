import { getDb } from './init.js';

export function getActiveProjects() {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM projects
    WHERE status = 'actif'
    ORDER BY name ASC
  `);
  
  return stmt.all();
}

export function addProject({ name, domain, description, keywords, notionPageId = null }) {
  const db = getDb();

  const stmt = db.prepare(`
    INSERT INTO projects (name, domain, description, keywords, notion_page_id)
    VALUES (?, ?, ?, ?, ?)
  `);

  const result = stmt.run(name, domain, description, JSON.stringify(keywords || []), notionPageId);
  return result.lastInsertRowid;
}

export function updateProjectNotionId(name: string, notionPageId: string) {
  const db = getDb();
  const stmt = db.prepare(`UPDATE projects SET notion_page_id = ? WHERE name = ?`);
  stmt.run(notionPageId, name);
}

export function getProjectByName(name) {
  const db = getDb();
  return db.prepare(`SELECT * FROM projects WHERE name = ?`).get(name);
}

export function getProjectByNotionId(notionPageId: string) {
  const db = getDb();
  return db.prepare(`SELECT * FROM projects WHERE notion_page_id = ?`).get(notionPageId) as any;
}

export function updateProjectSectionIds(notionPageId: string, sectionIds: Record<string, string>): void {
  const db = getDb();
  db.prepare(`UPDATE projects SET notion_section_ids = ? WHERE notion_page_id = ?`)
    .run(JSON.stringify(sectionIds), notionPageId);
}

export function getNotionContainer(domain: 'pro' | 'perso'): string | null {
  const db = getDb();
  const row = db.prepare(`SELECT page_id FROM notion_containers WHERE domain = ?`).get(domain) as any;
  return row?.page_id ?? null;
}

export function setNotionContainer(domain: 'pro' | 'perso', pageId: string): void {
  const db = getDb();
  db.prepare(`INSERT OR REPLACE INTO notion_containers (domain, page_id) VALUES (?, ?)`).run(domain, pageId);
}
