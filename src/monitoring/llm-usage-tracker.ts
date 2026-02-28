import fs from 'fs/promises';
import path from 'path';
import { CONFIG } from '../config/index.js';

const USAGE_LOG = path.join(CONFIG.dataDir, 'llm-usage.jsonl');

export interface UsageEntry {
  timestamp: string;
  model: string;
  taskType: string;
  success: boolean;
  tokensUsed: number;
  latencyMs: number;
  messagePreview: string;
}

export async function logLLMUsage(entry: UsageEntry): Promise<void> {
  try {
    await fs.appendFile(USAGE_LOG, JSON.stringify(entry) + '\n');
  } catch {
    // Ne pas bloquer le flux principal si le log échoue
  }
}

export async function getUsageStats(daysBack = 7) {
  try {
    const content = await fs.readFile(USAGE_LOG, 'utf-8');
    const cutoff = Date.now() - daysBack * 24 * 60 * 60 * 1000;

    const entries: UsageEntry[] = content
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
      .filter(e => new Date(e.timestamp).getTime() > cutoff);

    const byTaskType: Record<string, { haiku: number; sonnet: number; opus: number; failures: number }> = {};
    let totalTokens = 0;
    let totalLatency = 0;

    for (const e of entries) {
      if (!byTaskType[e.taskType]) {
        byTaskType[e.taskType] = { haiku: 0, sonnet: 0, opus: 0, failures: 0 };
      }
      if (e.model.includes('haiku'))  byTaskType[e.taskType].haiku++;
      if (e.model.includes('sonnet')) byTaskType[e.taskType].sonnet++;
      if (e.model.includes('opus'))   byTaskType[e.taskType].opus++;
      if (!e.success)                 byTaskType[e.taskType].failures++;
      totalTokens  += e.tokensUsed;
      totalLatency += e.latencyMs;
    }

    return {
      totalCalls: entries.length,
      daysBack,
      avgLatencyMs: entries.length ? Math.round(totalLatency / entries.length) : 0,
      totalTokens,
      byTaskType,
    };
  } catch {
    return { totalCalls: 0, daysBack, avgLatencyMs: 0, totalTokens: 0, byTaskType: {} };
  }
}
