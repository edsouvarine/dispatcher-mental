import { getDb } from './init.js';

/**
 * Vérifie si une alerte a déjà été envoyée récemment
 * @param alertType - Type d'alerte (deadline, inactive_project, routine, etc.)
 * @param alertKey - Clé unique (ex: "project:Mutualia", "reminder:42")
 * @param cooldownHours - Ne pas renvoyer avant X heures (défaut 24h)
 * @returns true si l'alerte peut être envoyée
 */
export function canSendAlert(alertType: string, alertKey: string, cooldownHours = 24): boolean {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT sent_at FROM heartbeat_log
    WHERE alert_type = ? AND alert_key = ?
    AND sent_at > datetime('now', ?)
  `);
  const existing = stmt.get(alertType, alertKey, `-${cooldownHours} hours`) as { sent_at: string } | undefined;
  return !existing;
}

/**
 * Enregistre qu'une alerte a été envoyée
 */
export function logAlert(alertType: string, alertKey: string): void {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO heartbeat_log (alert_type, alert_key, sent_at)
    VALUES (?, ?, datetime('now'))
  `);
  stmt.run(alertType, alertKey);
}

/**
 * Nettoyer les vieux logs (> 30 jours)
 */
export function cleanOldAlerts(): void {
  const db = getDb();
  const stmt = db.prepare(`
    DELETE FROM heartbeat_log WHERE sent_at < datetime('now', '-30 days')
  `);
  stmt.run();
}

/**
 * Récupère l'historique des alertes récentes
 */
export function getRecentAlerts(limit = 10): Array<{ alert_type: string; alert_key: string; sent_at: string }> {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT alert_type, alert_key, sent_at 
    FROM heartbeat_log 
    ORDER BY sent_at DESC 
    LIMIT ?
  `);
  return stmt.all(limit) as Array<{ alert_type: string; alert_key: string; sent_at: string }>;
}
