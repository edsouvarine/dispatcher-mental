import Anthropic from '@anthropic-ai/sdk';
import { CONFIG } from '../config/index.js';
import { tools } from './tools.js';
import { systemPrompt } from './system-prompt.js';
import { logLLMUsage } from '../monitoring/llm-usage-tracker.js';

// ─── Clients ───────────────────────────────────────────────────────────────

const anthropicClient = CONFIG.anthropicApiKey
  ? new Anthropic({ apiKey: CONFIG.anthropicApiKey })
  : null;

const RETRY_DELAYS_MS = [3000, 7000, 15000];

async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isRetryable = err instanceof Error && (
        err.message.includes('529') ||
        err.message.toLowerCase().includes('overloaded') ||
        err.message.includes('EAIAGAIN') ||
        err.message.includes('ECONNRESET') ||
        err.message.includes('ETIMEDOUT') ||
        err.message.includes('fetch failed')
      );
      if (isRetryable && attempt < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[attempt];
        console.log(JSON.stringify({ level: 'warn', event: 'llm_retry', label, attempt: attempt + 1, delayMs: delay }));
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
  throw new Error('withRetry: unreachable');
}

// ─── Types internes (format Anthropic, utilisé partout dans le code) ────────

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
  is_error?: boolean;
}

// Bloc interne uniquement : porte le reasoning_content de kimi-k2.5
interface ReasoningBlock {
  type: 'reasoning';
  text: string;
}

type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock | ReasoningBlock;

export interface Message {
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

// ─── Adaptateur Kimi (OpenAI-compatible → format Anthropic) ─────────────────

function toOpenAITools(anthropicTools: Anthropic.Tool[]) {
  return anthropicTools.map(t => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: (t.input_schema as any),
    }
  }));
}

function toOpenAIMessages(messages: Message[], sysPrompt: string) {
  const result: any[] = [{ role: 'system', content: sysPrompt }];

  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      result.push({ role: msg.role, content: msg.content });
      continue;
    }

    if (msg.role === 'assistant') {
      const textParts = (msg.content as ContentBlock[]).filter(b => b.type === 'text') as TextBlock[];
      const toolCalls = (msg.content as ContentBlock[]).filter(b => b.type === 'tool_use') as ToolUseBlock[];
      const reasoningBlocks = (msg.content as ContentBlock[]).filter(b => b.type === 'reasoning') as ReasoningBlock[];
      const entry: any = { role: 'assistant', content: textParts.map(t => t.text).join('\n') || null };
      // kimi-k2.5 "thinking" : reasoning_content DOIT être renvoyé dans les tours suivants
      if (reasoningBlocks.length > 0) {
        entry.reasoning_content = reasoningBlocks[0].text;
      }
      if (toolCalls.length > 0) {
        entry.tool_calls = toolCalls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.input) }
        }));
      }
      result.push(entry);
    } else {
      // user : peut contenir tool_result
      const blocks = msg.content as ContentBlock[];
      const toolResults = blocks.filter(b => b.type === 'tool_result') as ToolResultBlock[];
      const textBlocks = blocks.filter(b => b.type === 'text') as TextBlock[];

      for (const tr of toolResults) {
        result.push({ role: 'tool', tool_call_id: tr.tool_use_id, content: tr.content });
      }
      if (textBlocks.length > 0) {
        result.push({ role: 'user', content: textBlocks.map(t => t.text).join('\n') });
      }
    }
  }

  return result;
}

function fromOpenAIResponse(response: any): any {
  const choice = response.choices?.[0];
  const message = choice?.message;
  const finishReason = choice?.finish_reason;

  const content: ContentBlock[] = [];

  // kimi-k2.5 "thinking" : conserver reasoning_content pour le renvoyer au tour suivant
  if (message?.reasoning_content) {
    content.push({ type: 'reasoning', text: message.reasoning_content } as ReasoningBlock);
  }

  if (message?.content) {
    content.push({ type: 'text', text: message.content });
  }

  if (message?.tool_calls) {
    for (const tc of message.tool_calls) {
      content.push({
        type: 'tool_use',
        id: tc.id,
        name: tc.function.name,
        input: (() => { try { return JSON.parse(tc.function.arguments); } catch { return {}; } })()
      });
    }
  }

  return {
    content,
    stop_reason: finishReason === 'tool_calls' ? 'tool_use' : 'end_turn',
    usage: {
      input_tokens: response.usage?.prompt_tokens ?? 0,
      output_tokens: response.usage?.completion_tokens ?? 0,
    }
  };
}

async function callKimi(messages: Message[], sysPrompt: string, toolsParam: Anthropic.Tool[], model: string, maxTokens: number) {
  const openaiMessages = toOpenAIMessages(messages, sysPrompt);
  const openaiTools = toOpenAITools(toolsParam);

  // kimi-k2.5 est un modèle de raisonnement : seule temperature=1 est acceptée
  const temperature = model === 'kimi-k2.5' ? 1 : 0.3;

  const body = JSON.stringify({
    model,
    messages: openaiMessages,
    tools: openaiTools.length > 0 ? openaiTools : undefined,
    max_tokens: maxTokens,
    temperature,
  });

  const response = await fetch(`${CONFIG.kimiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CONFIG.kimiApiKey}`,
    },
    body,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Kimi API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  return fromOpenAIResponse(data);
}

// ─── callLLM : point d'entrée unique ────────────────────────────────────────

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
  const provider = CONFIG.llmProvider;

  let messages: Message[];
  if (typeof input === 'string') {
    const fullMessage = context ? `${context}\n\n## Nouveau message\n${input}` : input;
    messages = [{ role: 'user', content: fullMessage }];
  } else {
    messages = input;
  }

  console.log(JSON.stringify({ level: 'info', event: 'llm_request', model, provider, messageCount: messages.length, hasTools: toolsParam.length > 0 }));

  const startTime = Date.now();

  let response: any;

  if (provider === 'kimi') {
    response = await withRetry(
      () => callKimi(messages, sysPrompt, toolsParam, model, maxTokens),
      `kimi/${taskType}`
    );
  } else {
    if (!anthropicClient) throw new Error('ANTHROPIC_API_KEY manquante');
    response = await withRetry(
      () => anthropicClient.messages.create({
        model,
        max_tokens: maxTokens,
        system: sysPrompt,
        tools: toolsParam,
        messages: messages as Anthropic.MessageParam[]
      }),
      `${model}/${taskType}`
    );
  }

  const duration = Date.now() - startTime;
  const tokensUsed = (response.usage?.input_tokens ?? 0) + (response.usage?.output_tokens ?? 0);

  console.log(JSON.stringify({
    level: 'info', event: 'llm_response', model, provider, taskType,
    durationMs: duration,
    inputTokens: response.usage?.input_tokens,
    outputTokens: response.usage?.output_tokens,
    contentBlocks: response.content?.length,
    stopReason: response.stop_reason
  }));

  const preview = typeof input === 'string'
    ? input.substring(0, 100)
    : (messages[0]?.content as string)?.substring?.(0, 100) ?? '';

  void logLLMUsage({ timestamp: new Date().toISOString(), model, taskType, success: true, tokensUsed, latencyMs: duration, messagePreview: preview });

  return response;
}

export type { ContentBlock, TextBlock, ToolUseBlock, ToolResultBlock };
