import { getDb } from './init.js';

export function saveFragment({ userId, messageText, parsedIntent, actionsTaken, domain, linkedProject }) {
  const db = getDb();
  
  const stmt = db.prepare(`
    INSERT INTO fragments (user_id, message_text, parsed_intent, actions_taken, domain, linked_project)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  
  const result = stmt.run(
    userId,
    messageText,
    parsedIntent,
    actionsTaken,
    domain,
    linkedProject
  );
  
  return result.lastInsertRowid;
}

export function getRecentFragments(userId, limit = 10) {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM fragments
    WHERE user_id = ?
    AND created_at >= datetime('now', '-24 hours')
    ORDER BY created_at DESC
    LIMIT ?
  `);
  
  return stmt.all(userId, limit);
}

export function getAllFragmentsToday(userId) {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM fragments
    WHERE user_id = ?
    AND date(created_at) = date('now')
    ORDER BY created_at ASC
  `);
  
  return stmt.all(userId);
}

/**
 * Récupère la date de la dernière activité pour un projet donné
 * Utilisé par le heartbeat pour détecter les projets inactifs
 */
export function getLastFragmentDate(projectName: string): string | null {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT MAX(created_at) as last_activity FROM fragments
    WHERE linked_project = ?
  `);
  const result = stmt.get(projectName) as { last_activity: string } | undefined;
  return result?.last_activity || null;
}
