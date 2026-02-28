import { getDb } from './init.js';

export function saveTodoMessage(telegramMessageId: number, taskIds: string[]): void {
  const db = getDb();
  db.prepare(`
    INSERT OR REPLACE INTO todo_messages (telegram_message_id, task_ids_json)
    VALUES (?, ?)
  `).run(telegramMessageId, JSON.stringify(taskIds));
}

export function getTodoMessageByTaskId(taskId: string): {
  telegramMessageId: number;
  taskIds: string[];
} | undefined {
  const db = getDb();
  // Cherche dans les 50 derniers messages pour trouver celui qui contient ce taskId
  const rows = db.prepare(
    'SELECT telegram_message_id, task_ids_json FROM todo_messages ORDER BY sent_at DESC LIMIT 50'
  ).all() as any[];

  for (const row of rows) {
    const taskIds: string[] = JSON.parse(row.task_ids_json);
    if (taskIds.includes(taskId)) {
      return { telegramMessageId: row.telegram_message_id, taskIds };
    }
  }
  return undefined;
}
