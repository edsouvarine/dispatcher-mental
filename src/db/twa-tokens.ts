import { getDb } from './init.js';
import crypto from 'crypto';

export interface TwaToken {
  id: string;
  sujet: string;
  contenu: string;
  destinataire?: string;
  createdAt: string;
  expiresAt: string;
  used: number;
}

/**
 * Crée un token d'accès TWA pour l'édition d'un brouillon mail.
 * Expire après 30 minutes.
 */
export function createTwaToken(data: {
  sujet: string;
  contenu: string;
  destinataire?: string;
}): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO twa_tokens (id, sujet, contenu, destinataire, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, data.sujet, data.contenu, data.destinataire ?? null, expiresAt);

  return id;
}

/**
 * Récupère un token valide (non expiré, non utilisé).
 */
export function getTwaToken(id: string): TwaToken | undefined {
  const db = getDb();
  const row = db.prepare(
    `SELECT * FROM twa_tokens WHERE id = ? AND expires_at > datetime('now') AND used = 0`
  ).get(id) as any;

  if (!row) return undefined;

  return {
    id: row.id,
    sujet: row.sujet,
    contenu: row.contenu,
    destinataire: row.destinataire ?? undefined,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    used: row.used,
  };
}

/**
 * Met à jour le brouillon (après édition dans la TWA).
 */
export function updateTwaTokenDraft(id: string, sujet: string, contenu: string): void {
  const db = getDb();
  db.prepare(
    'UPDATE twa_tokens SET sujet = ?, contenu = ? WHERE id = ?'
  ).run(sujet, contenu, id);
}

/**
 * Marque le token comme utilisé (après envoi).
 */
export function markTwaTokenUsed(id: string): void {
  const db = getDb();
  db.prepare('UPDATE twa_tokens SET used = 1 WHERE id = ?').run(id);
}

/**
 * Supprime un token (après annulation).
 */
export function deleteTwaToken(id: string): void {
  const db = getDb();
  db.prepare('DELETE FROM twa_tokens WHERE id = ?').run(id);
}
