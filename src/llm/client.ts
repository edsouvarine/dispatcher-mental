import Anthropic from '@anthropic-ai/sdk';
import { CONFIG } from '../config/index.js';
import { tools } from './tools.js';
import { systemPrompt } from './system-prompt.js';

const client = new Anthropic({ apiKey: CONFIG.anthropicApiKey });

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
  const maxTokens = options.maxTokens || 1024;
  const toolsParam = (options.tools !== undefined ? options.tools : tools) as Anthropic.Tool[];
  const sysPrompt = options.systemPrompt || systemPrompt;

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

  const response = await client.messages.create({
    model: model,
    max_tokens: maxTokens,
    system: sysPrompt,
    tools: toolsParam,
    messages: messages as Anthropic.MessageParam[]
  });

  const duration = Date.now() - startTime;

  console.log(JSON.stringify({
    level: 'info',
    event: 'llm_response',
    model,
    durationMs: duration,
    inputTokens: response.usage?.input_tokens,
    outputTokens: response.usage?.output_tokens,
    contentBlocks: response.content?.length,
    stopReason: response.stop_reason
  }));

  return response;
}

// Export des types pour utilisation externe
export type { Message, ContentBlock, TextBlock, ToolUseBlock, ToolResultBlock };
