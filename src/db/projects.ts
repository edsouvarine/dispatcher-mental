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

export function addProject({ name, domain, description, keywords }) {
  const db = getDb();
  
  const stmt = db.prepare(`
    INSERT INTO projects (name, domain, description, keywords)
    VALUES (?, ?, ?, ?)
  `);
  
  const result = stmt.run(name, domain, description, JSON.stringify(keywords || []));
  return result.lastInsertRowid;
}

export function getProjectByName(name) {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM projects WHERE name = ?
  `);
  
  return stmt.get(name);
}
