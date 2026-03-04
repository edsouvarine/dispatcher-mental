/**
 * Boucle agentic canonique — partagée par /webhook/telegram et /dispatch
 *
 * Corrections vs anciennes versions locales :
 *  - Utilise stop_reason pour détecter la fin (end_turn / tool_use)
 *  - MAX_TURNS atteint → retourne le dernier texte connu, SANS appel LLM supplémentaire
 *  - Détecte stop_loop:true (ask_clarification) et interrompt immédiatement
 */

import { callLLM, type Message, type ContentBlock } from './client.js';
import { executeSingleTool } from './executor.js';
import { getRecentFragments } from '../db/fragments.js';
import { selectModel } from './model-router.js';
import { saveSandboxSession } from '../db/sandbox-sessions.js';
import { sendSandboxPausePrompt } from '../telegram/inline-buttons.js';
import { CONFIG } from '../config/index.js';

const MAX_TURNS = 10;

export interface AgenticResult {
  reply: string;
  actions: any[];
  turns: number;
  model: string;
  taskType: string;
  stopped_for_clarification?: boolean;
  paused_for_continuation?: boolean;
  sessionId?: string;
}

export async function runAgenticLoop(
  initialMessage: string,
  context: string,
  userId: string
): Promise<AgenticResult> {
  const allActions: any[] = [];

  // Sélection du modèle selon le message
  const recentFragments = getRecentFragments(userId, 10);
  const { model, taskType, reason } = selectModel(initialMessage, recentFragments.length);
  console.log(JSON.stringify({ level: 'info', event: 'model_selected', model, taskType, reason }));

  // Construire le message initial avec contexte
  const contextMessage = context
    ? `${context}\n\n## Nouveau message\n${initialMessage}`
    : initialMessage;

  const messages: Message[] = [
    { role: 'user', content: contextMessage }
  ];

  let turn = 0;
  let finalReply = '';
  let lastKnownText = '';
  let totalOutputTokens = 0;

  while (turn < MAX_TURNS) {
    turn++;
    console.log(JSON.stringify({
      level: 'info',
      event: 'agentic_turn_start',
      turn,
      maxTurns: MAX_TURNS
    }));

    const response = await callLLM(messages, '', { model, taskType, maxTokens: CONFIG.agenticMaxOutputTokens });
    totalOutputTokens += response.usage?.output_tokens ?? 0;

    // Accumuler le texte connu de ce tour
    const textBlocks = response.content.filter((b: any) => b.type === 'text');
    const turnText = textBlocks.map((b: any) => b.text).join('\n');
    if (turnText) lastKnownText = turnText;

    // Fin normale : le LLM a terminé sans outil
    if (response.stop_reason === 'end_turn') {
      finalReply = turnText || '✅ Actions traitées';
      console.log(JSON.stringify({
        level: 'info',
        event: 'agentic_turn_end',
        turn,
        reason: 'end_turn',
        totalActions: allActions.length
      }));
      break;
    }

    // max_tokens : outil tronqué (code coupé) ou pas d'outil du tout → pause sandbox
    const hasToolUseBlocks = response.content.some((b: any) => b.type === 'tool_use');
    const hasTruncatedToolUse = response.stop_reason === 'max_tokens' && hasToolUseBlocks &&
      response.content.some((b: any) => b.type === 'tool_use' && !(b as any).input?.code);
    if (response.stop_reason === 'max_tokens' && (!hasToolUseBlocks || hasTruncatedToolUse)) {
      const hasSandboxActions = allActions.some((a: any) => a.tool === 'execute_script');
      if (hasSandboxActions) {
        console.log(JSON.stringify({
          level: 'info',
          event: 'sandbox_paused_max_tokens',
          turn,
          truncatedToolUse: hasTruncatedToolUse,
          totalOutputTokens
        }));
        const sessionId = saveSandboxSession({
          userId,
          messagesJson: JSON.stringify(messages),
          partialResponseJson: JSON.stringify(response.content),
          allActionsJson: JSON.stringify(allActions),
          model,
          taskType,
          turnsDone: turn,
          totalOutputTokens,
        });
        await sendSandboxPausePrompt(sessionId, totalOutputTokens);
        return {
          reply: lastKnownText || '',
          actions: allActions,
          turns: turn,
          model,
          taskType,
          paused_for_continuation: true,
          sessionId,
        };
      }
      // Non-sandbox : on laisse la boucle continuer jusqu'à MAX_TURNS
    }

    // Le LLM veut utiliser des outils (max_tokens avec tool_use complet géré ici)
    if (response.stop_reason === 'tool_use' || (response.stop_reason === 'max_tokens' && hasToolUseBlocks && !hasTruncatedToolUse)) {
      const toolResults: ContentBlock[] = [];
      let stopLoop = false;

      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;

        const toolBlock = block as any;
        console.log(JSON.stringify({
          level: 'info',
          event: 'tool_call',
          turn,
          tool: toolBlock.name,
          toolInput: JSON.stringify(toolBlock.input).substring(0, 200)
        }));

        const result = await executeSingleTool(toolBlock.name, toolBlock.input, userId);

        allActions.push({
          tool: toolBlock.name,
          params: toolBlock.input,
          result
        });

        const MAX_TOOL_RESULT_CHARS = CONFIG.contextMaxToolResultChars;
        let resultContent = JSON.stringify(result);
        if (resultContent.length > MAX_TOOL_RESULT_CHARS) {
          resultContent = resultContent.substring(0, MAX_TOOL_RESULT_CHARS) + '…[tronqué]';
        }
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolBlock.id,
          content: resultContent
        } as ContentBlock);

        // ask_clarification demande d'arrêter la boucle immédiatement
        if ((result as any).stop_loop === true) {
          stopLoop = true;
          console.log(JSON.stringify({
            level: 'info',
            event: 'agentic_stopped_for_clarification',
            turn
          }));
          break;
        }

        console.log(JSON.stringify({
          level: 'info',
          event: 'tool_result',
          turn,
          tool: toolBlock.name,
          success: (result as any).success ?? (result as any).ready ?? true
        }));
      }

      if (stopLoop) {
        return {
          reply: '',
          actions: allActions,
          turns: turn,
          model,
          taskType,
          stopped_for_clarification: true
        };
      }

      // Ajouter l'échange assistant + tool_results à l'historique
      messages.push({
        role: 'assistant',
        content: response.content as ContentBlock[]
      });
      messages.push({
        role: 'user',
        content: toolResults
      });

      console.log(JSON.stringify({
        level: 'info',
        event: 'agentic_turn_complete',
        turn,
        toolsExecuted: toolResults.length
      }));
    }
  }

  // MAX_TURNS atteint → retourner le dernier texte connu, sans appel LLM supplémentaire
  if (!finalReply) {
    console.log(JSON.stringify({
      level: 'warn',
      event: 'agentic_max_turns_reached',
      maxTurns: MAX_TURNS
    }));
    finalReply = lastKnownText || '✅ Actions traitées (maximum de tours atteint)';
  }

  return { reply: finalReply, actions: allActions, turns: turn, model, taskType };
}
