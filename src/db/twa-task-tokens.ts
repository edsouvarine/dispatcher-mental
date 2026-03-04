import { getDb } from './init.js';
import crypto from 'crypto';

/**
 * Crée un token de session pour la TWA Todo List.
 * Expire après 8 heures.
 */
export function createTaskToken(taskIds: string[]): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO twa_task_tokens (id, task_ids_json, expires_at)
    VALUES (?, ?, ?)
  `).run(id, JSON.stringify(taskIds), expiresAt);

  return id;
}

/**
 * Récupère un token valide (non expiré).
 * Retourne null si expiré ou introuvable.
 */
export function getTaskToken(id: string): { taskIds: string[] } | null {
  const db = getDb();
  const row = db.prepare(
    `SELECT task_ids_json FROM twa_task_tokens WHERE id = ? AND expires_at > datetime('now')`
  ).get(id) as any;

  if (!row) return null;

  return { taskIds: JSON.parse(row.task_ids_json) };
}
