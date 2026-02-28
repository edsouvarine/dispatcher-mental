import { getDb } from './init.js';
import { cosineSimilarity } from '../connectors/ollama.js';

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

/**
 * Sauvegarde l'embedding d'un fragment (appelé de façon asynchrone après saveFragment).
 */
export function saveEmbedding(fragmentId: number | bigint, embedding: number[]): void {
  const db = getDb();
  const stmt = db.prepare(`UPDATE fragments SET embedding = ? WHERE id = ?`);
  stmt.run(JSON.stringify(embedding), fragmentId);
}

/**
 * Trouve les fragments sémantiquement proches d'un vecteur de requête.
 * Charge les fragments des 30 derniers jours avec embedding,
 * calcule la similarité cosinus, retourne les top-N.
 */
export function findSimilarFragments(
  queryEmbedding: number[],
  limit = 3,
  excludeId?: number | bigint
): Array<{ id: number; message_text: string; similarity: number; created_at: string; linked_project: string | null }> {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT id, message_text, embedding, created_at, linked_project
    FROM fragments
    WHERE embedding IS NOT NULL
    ${excludeId !== undefined ? 'AND id != ?' : ''}
    AND created_at >= datetime('now', '-30 days')
    ORDER BY created_at DESC
    LIMIT 500
  `);

  const rows: any[] = excludeId !== undefined ? stmt.all(excludeId) : stmt.all();

  return rows
    .map(row => {
      try {
        const emb: number[] = JSON.parse(row.embedding);
        return {
          id: row.id,
          message_text: row.message_text,
          similarity: cosineSimilarity(queryEmbedding, emb),
          created_at: row.created_at,
          linked_project: row.linked_project
        };
      } catch { return null; }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null && r.similarity > 0.6)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}
