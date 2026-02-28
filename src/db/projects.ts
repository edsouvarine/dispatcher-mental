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
  
  const stmt = db.prepare(`
    SELECT * FROM projects WHERE name = ?
  `);
  
  return stmt.get(name);
}
