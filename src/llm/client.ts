import Anthropic from '@anthropic-ai/sdk';
import { CONFIG } from '../config/index.js';
import { tools } from './tools.js';
import { systemPrompt } from './system-prompt.js';

const client = new Anthropic({ apiKey: CONFIG.anthropicApiKey });

interface LLMOptions {
  model?: string;
  maxTokens?: number;
  tools?: Anthropic.Tool[];
  systemPrompt?: string;
}

export async function callLLM(userMessage: string, context = '', options: LLMOptions = {}) {
  const model = options.model || CONFIG.dispatcherModel;
  const maxTokens = options.maxTokens || 1024;
  const toolsParam = (options.tools !== undefined ? options.tools : tools) as Anthropic.Tool[];
  const sysPrompt = options.systemPrompt || systemPrompt;

  const fullMessage = context
    ? `${context}\n\n## Nouveau message\n${userMessage}`
    : userMessage;

  console.log(JSON.stringify({
    level: 'info',
    event: 'llm_request',
    model,
    messageLength: fullMessage.length
  }));

  const startTime = Date.now();

  const response = await client.messages.create({
    model: model,
    max_tokens: maxTokens,
    system: sysPrompt,
    tools: toolsParam,
    messages: [{ role: 'user', content: fullMessage }]
  });

  const duration = Date.now() - startTime;

  console.log(JSON.stringify({
    level: 'info',
    event: 'llm_response',
    model,
    durationMs: duration,
    inputTokens: response.usage?.input_tokens,
    outputTokens: response.usage?.output_tokens,
    contentBlocks: response.content?.length
  }));

  return response;
}
