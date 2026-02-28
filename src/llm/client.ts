import Anthropic from '@anthropic-ai/sdk';
import { CONFIG } from '../config/index.js';
import { tools } from './tools.js';
import { systemPrompt } from './system-prompt.js';
import { logLLMUsage } from '../monitoring/llm-usage-tracker.js';

const client = new Anthropic({ apiKey: CONFIG.anthropicApiKey });

const RETRY_DELAYS_MS = [3000, 7000, 15000];

async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const is529 = err instanceof Error && (
        err.message.includes('529') || err.message.toLowerCase().includes('overloaded')
      );
      if (is529 && attempt < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[attempt];
        console.log(JSON.stringify({
          level: 'warn',
          event: 'llm_retry',
          label,
          attempt: attempt + 1,
          delayMs: delay
        }));
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
  throw new Error('withRetry: unreachable');
}

// Types Anthropic pour les messages
interface TextBlock {
  type: 'text';
  text: string;
}

interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
}

type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

interface Message {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

interface LLMOptions {
  model?: string;
  maxTokens?: number;
  tools?: Anthropic.Tool[];
  systemPrompt?: string;
  taskType?: string;
}

/**
 * Appelle l'API LLM (Claude)
 * Accepte soit un string (usage simple), soit un tableau de messages (boucle agentic)
 */
export async function callLLM(
  input: string | Message[], 
  context = '', 
  options: LLMOptions = {}
) {
  const model = options.model || CONFIG.dispatcherModel;
  const maxTokens = options.maxTokens || 2048;
  const toolsParam = (options.tools !== undefined ? options.tools : tools) as Anthropic.Tool[];
  const sysPrompt = options.systemPrompt || systemPrompt;
  const taskType = options.taskType || 'dispatch';

  let messages: Message[];

  // Accepter un string OU un tableau de messages
  if (typeof input === 'string') {
    const fullMessage = context
      ? `${context}\n\n## Nouveau message\n${input}`
      : input;
    messages = [{ role: 'user', content: fullMessage }];
  } else if (Array.isArray(input)) {
    messages = input;
  } else {
    throw new Error('callLLM: input must be a string or array of messages');
  }

  console.log(JSON.stringify({
    level: 'info',
    event: 'llm_request',
    model,
    messageCount: messages.length,
    hasTools: toolsParam.length > 0
  }));

  const startTime = Date.now();

  const response = await withRetry(
    () => client.messages.create({
      model: model,
      max_tokens: maxTokens,
      system: sysPrompt,
      tools: toolsParam,
      messages: messages as Anthropic.MessageParam[]
    }),
    `${model}/${taskType}`
  );

  const duration = Date.now() - startTime;
  const tokensUsed = (response.usage?.input_tokens ?? 0) + (response.usage?.output_tokens ?? 0);

  console.log(JSON.stringify({
    level: 'info',
    event: 'llm_response',
    model,
    taskType,
    durationMs: duration,
    inputTokens: response.usage?.input_tokens,
    outputTokens: response.usage?.output_tokens,
    contentBlocks: response.content?.length,
    stopReason: response.stop_reason
  }));

  // Tracker persistant (non-bloquant)
  const preview = typeof input === 'string'
    ? input.substring(0, 100)
    : (messages[0]?.content as string)?.substring?.(0, 100) ?? '';

  void logLLMUsage({
    timestamp: new Date().toISOString(),
    model,
    taskType,
    success: true,
    tokensUsed,
    latencyMs: duration,
    messagePreview: preview,
  });

  return response;
}

// Export des types pour utilisation externe
export type { Message, ContentBlock, TextBlock, ToolUseBlock, ToolResultBlock };
