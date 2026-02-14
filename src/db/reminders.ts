import { getDb } from './init.js';

export function addReminder({ userId, message, triggerAt, context, fragmentId }) {
  const db = getDb();
  
  const stmt = db.prepare(`
    INSERT INTO reminders (user_id, message, trigger_at, context, fragment_id)
    VALUES (?, ?, ?, ?, ?)
  `);
  
  const result = stmt.run(userId, message, triggerAt, context, fragmentId);
  return result.lastInsertRowid;
}

export function getPendingReminders() {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM reminders
    WHERE sent = FALSE
    AND trigger_at <= datetime('now', 'localtime')
    ORDER BY trigger_at ASC
  `);
  
  return stmt.all();
}

export function getPendingRemindersForUser(userId) {
  const db = getDb();
  
  const stmt = db.prepare(`
    SELECT * FROM reminders
    WHERE user_id = ?
    AND sent = FALSE
    ORDER BY trigger_at ASC
  `);
  
  return stmt.all(userId);
}

export function markReminderSent(id) {
  const db = getDb();
  
  const stmt = db.prepare(`
    UPDATE reminders SET sent = TRUE WHERE id = ?
  `);
  
  return stmt.run(id);
}
