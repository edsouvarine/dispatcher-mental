import { getDb } from './init.js';
import { randomUUID } from 'crypto';

export interface SandboxSession {
  id: string;
  userId: string;
  createdAt: string;
  status: 'paused' | 'completed' | 'stopped';
  messagesJson: string;
  partialResponseJson: string;
  allActionsJson: string;
  model: string;
  taskType: string;
  turnsDone: number;
  totalOutputTokens: number;
}

export function saveSandboxSession(data: Omit<SandboxSession, 'id' | 'createdAt' | 'status'>): string {
  const db = getDb();
  const id = randomUUID();
  db.prepare(`
    INSERT INTO sandbox_sessions
      (id, user_id, status, messages_json, partial_response_json, all_actions_json, model, task_type, turns_done, total_output_tokens)
    VALUES (?, ?, 'paused', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, data.userId,
    data.messagesJson, data.partialResponseJson, data.allActionsJson,
    data.model, data.taskType, data.turnsDone, data.totalOutputTokens
  );
  return id;
}

export function getSandboxSession(id: string): SandboxSession | undefined {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sandbox_sessions WHERE id = ?').get(id) as any;
  if (!row) return undefined;
  return {
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    status: row.status,
    messagesJson: row.messages_json,
    partialResponseJson: row.partial_response_json,
    allActionsJson: row.all_actions_json,
    model: row.model,
    taskType: row.task_type,
    turnsDone: row.turns_done,
    totalOutputTokens: row.total_output_tokens,
  };
}

export function updateSandboxSessionStatus(id: string, status: 'completed' | 'stopped'): void {
  const db = getDb();
  db.prepare('UPDATE sandbox_sessions SET status = ? WHERE id = ?').run(status, id);
}

export function updateSandboxSessionForResume(
  id: string,
  messagesJson: string,
  partialResponseJson: string,
  totalOutputTokens: number
): void {
  const db = getDb();
  db.prepare(`
    UPDATE sandbox_sessions
    SET messages_json = ?, partial_response_json = ?, total_output_tokens = ?
    WHERE id = ?
  `).run(messagesJson, partialResponseJson, totalOutputTokens, id);
}
