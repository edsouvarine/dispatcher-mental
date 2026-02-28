/**
 * Cowork Executor — Boucle agentic avancée (mode Cowork)
 * Utilise Claude Opus + tools étendus + max 10 tours
 */

import Anthropic from '@anthropic-ai/sdk';
import { getCoworkSystemPrompt } from './cowork-prompt.js';
import { allCoworkTools } from './tools.js';
import { executeCoworkTool } from './cowork-tool-executor.js';
import { CONFIG } from '../config/index.js';

const MAX_TURNS = 10; // Plus de tours qu'en mode telegram (5)

export interface CoworkResult {
  reply: string;
  actions: Array<{ tool: string; input: any; result: any }>;
  turns: number;
  model: string;
  filesWritten: string[];
}

export async function runCoworkLoop(params: {
  message: string;
  userId: string;
  sessionId?: string;
  attachedFiles?: string[];
}): Promise<CoworkResult> {
  const client = new Anthropic({ apiKey: CONFIG.anthropicApiKey });
  
  // Utiliser COWORK_MODEL (Opus) ou fallback sur le modèle configuré
  const model = process.env.COWORK_MODEL || CONFIG.dispatcherModel;
  const systemPrompt = getCoworkSystemPrompt();

  // Construction du message initial avec fichiers attachés si présents
  let initialContent = params.message;
  if (params.attachedFiles && params.attachedFiles.length > 0) {
    initialContent += `\n\n[Fichiers attachés: ${params.attachedFiles.join(', ')}]`;
  }

  const messages: any[] = [
    { role: 'user', content: initialContent }
  ];

  const actions: Array<{ tool: string; input: any; result: any }> = [];
  const filesWritten: string[] = [];
  let turns = 0;

  while (turns < MAX_TURNS) {
    turns++;

    const response = await client.messages.create({
      model,
      max_tokens: 4096, // Plus long qu'en mode telegram (1024)
      system: systemPrompt,
      tools: allCoworkTools as any,
      messages
    });

    // Accumuler la réponse dans messages
    messages.push({ role: 'assistant', content: response.content });

    // Fin normale : le LLM a terminé
    if (response.stop_reason === 'end_turn') {
      const textBlock = response.content.find((b: any) => b.type === 'text') as any;
      const reply = textBlock?.text || '';
      return { reply, actions, turns, model, filesWritten };
    }

    // Exécution des tools
    if (response.stop_reason === 'tool_use') {
      const toolResults: any[] = [];

      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;

        let result: any;
        try {
          result = await executeCoworkTool(block.name, block.input);

          // Tracker les fichiers écrits
          if (block.name === 'write_file' && result?.path) {
            filesWritten.push(result.path);
          }
        } catch (err: any) {
          result = { error: err.message };
        }

        actions.push({ tool: block.name, input: block.input, result });
        toolResults.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: JSON.stringify(result)
        });
      }

      messages.push({ role: 'user', content: toolResults });
    }
  }

  // Max turns atteint
  const lastText = messages
    .filter((m: any) => m.role === 'assistant')
    .flatMap((m: any) => Array.isArray(m.content) ? m.content : [m.content])
    .filter((b: any) => b?.type === 'text')
    .pop()?.text || 'Tâche incomplète (max tours atteint)';

  return { reply: lastText || '', actions, turns, model, filesWritten };
}
