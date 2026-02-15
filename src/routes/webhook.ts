import { Router } from 'express';
import { z } from 'zod';
import { callLLM, type Message, type ContentBlock } from '../llm/client.js';
import { executeSingleTool } from '../llm/executor.js';
import { buildContext } from '../llm/context-builder.js';
import { saveFragment } from '../db/fragments.js';
import { answerCallbackQuery } from '../telegram/inline-buttons.js';
import { getActiveProjects } from '../db/projects.js';
import type { Domain } from '../types/index.js';

const router = Router();

// Nombre maximum de tours dans la boucle agentic
const MAX_TURNS = 5;

// Validation du payload
const messageSchema = z.object({
  id: z.string().uuid().optional(),
  text: z.string().min(1),
  from: z.string().min(1),
  timestamp: z.number().optional(),
  domain: z.enum(['pro', 'perso']).nullable().optional(),
  metadata: z.any().optional(),
});

function buildConfirmationReply(reply: string, actions: any[], fragmentId: string | number): string {
  const summaries: string[] = [];

  for (const action of actions) {
    const mock = action.result?.mock ? ' *(simulation)*' : '';
    switch (action.tool) {
      case 'create_task':
        summaries.push(`📝 Tâche créée${mock} : ${action.params.title}`);
        break;
      case 'create_event':
        summaries.push(`📅 Événement${mock} : ${action.params.title}`);
        break;
      case 'draft_email':
        summaries.push(`📧 Brouillon${mock} : ${action.params.subject} → ${action.params.to}`);
        break;
      case 'save_note':
        summaries.push(`📌 Note sauvegardée${mock}`);
        break;
      case 'set_reminder':
        summaries.push(`⏰ Rappel : ${action.result?.formatted || action.params.when}`);
        break;
      case 'create_project':
        summaries.push(`📁 Projet créé${mock} : ${action.params.name}`);
        break;
      case 'add_to_notion':
        summaries.push(`📝 Ajouté à Notion${mock} : ${action.params.title} (${action.params.database})`);
        break;
      case 'search_notion':
        summaries.push(`🔍 Recherche Notion${mock} : "${action.params.query}"`);
        break;
      case 'ask_clarification':
        // Already sent directly via Telegram, skip
        break;
    }
  }

  summaries.push(`💾 Fragment #${fragmentId} enregistré`);

  const parts: string[] = [];
  if (reply && reply !== '✅ Actions traitées') parts.push(reply);
  if (summaries.length > 0) parts.push(summaries.join('\n'));

  return parts.join('\n\n') || '✅ Actions traitées';
}

/**
 * Boucle agentic principale
 * Le LLM appelle des tools, reçoit les résultats, et peut enchaîner jusqu'à MAX_TURNS tours
 */
async function runAgenticLoop(
  initialMessage: string,
  context: string,
  userId: string
): Promise<{ reply: string; actions: any[]; turns: number }> {
  const allActions: any[] = [];
  
  // Construire le message initial avec contexte
  const contextMessage = context
    ? `${context}\n\n## Nouveau message\n${initialMessage}`
    : initialMessage;

  // Initialiser l'historique des messages
  const messages: Message[] = [
    { role: 'user', content: contextMessage }
  ];

  let turn = 0;
  let finalReply = '';

  while (turn < MAX_TURNS) {
    turn++;
    console.log(JSON.stringify({
      level: 'info',
      event: 'agentic_turn_start',
      turn,
      maxTurns: MAX_TURNS
    }));

    // Appeler le LLM avec l'historique complet
    const response = await callLLM(messages);

    // Vérifier si le LLM veut utiliser des tools
    const hasToolUse = response.content.some((block: any) => block.type === 'tool_use');
    const textBlocks = response.content.filter((block: any) => block.type === 'text');
    
    // Extraire le texte de réponse
    const turnReply = textBlocks.map((b: any) => b.text).join('\n');

    if (!hasToolUse) {
      // Le LLM a répondu sans tool → fin de la boucle
      finalReply = turnReply || '✅ Actions traitées';
      console.log(JSON.stringify({
        level: 'info',
        event: 'agentic_turn_end',
        turn,
        reason: 'no_tool_use',
        totalActions: allActions.length
      }));
      break;
    }

    // Le LLM veut utiliser des tools → les exécuter
    const toolResults: ContentBlock[] = [];
    
    for (const block of response.content) {
      if (block.type === 'tool_use') {
        const toolBlock = block as any;
        console.log(JSON.stringify({
          level: 'info',
          event: 'tool_call',
          turn,
          tool: toolBlock.name,
          toolInput: JSON.stringify(toolBlock.input).substring(0, 200)
        }));

        // Exécuter le tool
        const result = await executeSingleTool(toolBlock.name, toolBlock.input, userId);
        
        allActions.push({
          tool: toolBlock.name,
          params: toolBlock.input,
          result: result
        });

        // Formater le résultat pour le renvoyer au LLM
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolBlock.id,
          content: JSON.stringify(result)
        } as ContentBlock);

        console.log(JSON.stringify({
          level: 'info',
          event: 'tool_result',
          turn,
          tool: toolBlock.name,
          success: result.success
        }));
      }
    }

    // Ajouter la réponse de l'assistant à l'historique
    messages.push({
      role: 'assistant',
      content: response.content as ContentBlock[]
    });

    // Ajouter les résultats des tools comme nouveau message utilisateur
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

    // Si c'est le dernier tour, on récupère quand même une réponse finale
    if (turn === MAX_TURNS) {
      console.log(JSON.stringify({
        level: 'warn',
        event: 'agentic_max_turns_reached',
        maxTurns: MAX_TURNS
      }));
      
      // Un dernier appel pour obtenir une réponse textuelle
      const finalResponse = await callLLM(messages);
      const finalTextBlocks = finalResponse.content.filter((block: any) => block.type === 'text');
      finalReply = finalTextBlocks.map((b: any) => b.text).join('\n') || '✅ Actions traitées (maximum de tours atteint)';
    }
  }

  return {
    reply: finalReply,
    actions: allActions,
    turns: turn
  };
}

// POST /webhook/telegram - Réception des messages depuis n8n
router.post('/telegram', async (req, res, next) => {
  try {
    const validated = messageSchema.parse(req.body);

    const message = {
      id: validated.id || crypto.randomUUID(),
      text: validated.text,
      from: validated.from,
      timestamp: validated.timestamp || Date.now(),
      domain: (validated.domain ?? undefined) as Domain | undefined,
      metadata: validated.metadata,
    };

    console.log(JSON.stringify({
      level: 'info',
      event: 'webhook_received',
      userId: message.from,
      messageLength: message.text.length,
      timestamp: new Date(message.timestamp).toISOString()
    }));

    // Build context
    const context = buildContext(message.from);

    // === BOUCLE AGENTIC ===
    const result = await runAgenticLoop(message.text, context, message.from);

    // Save fragment avec toutes les actions
    const fragmentId = saveFragment({
      userId: message.from,
      messageText: message.text,
      parsedIntent: JSON.stringify(result.actions.map((a: {tool: string}) => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: (['pro', 'perso'].includes((result.actions[0] as any)?.params?.domain) ? (result.actions[0] as any).params.domain : 'ambiguous'),
      linkedProject: (result.actions.find((a: any) => a.params?.project) as any)?.params?.project || null
    });

    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_completed',
      fragmentId,
      actionsCount: result.actions.length,
      turns: result.turns,
      userId: message.from
    }));

    // Build enriched reply with action confirmation
    const enrichedReply = buildConfirmationReply(result.reply, result.actions, fragmentId);

    res.json({
      success: true,
      data: {
        messageId: message.id,
        reply: enrichedReply,
        actions: result.actions,
        turns: result.turns,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /webhook/callback - Boutons inline Telegram (callback_query)
router.post('/callback', async (req, res, next) => {
  try {
    const { callback_query_id, data, from } = req.body;

    if (!callback_query_id || !data) {
      return res.json({ success: false, error: 'callback_query_id et data requis' });
    }

    const userId = from || 'nico';
    const [action, ...args] = data.split(':');

    console.log(JSON.stringify({
      level: 'info',
      event: 'callback_received',
      action,
      args,
      userId
    }));

    switch (action) {
      case 'confirm_link': {
        // L'utilisateur confirme la liaison à un projet
        const projectSlug = args[0];
        const projects = getActiveProjects();
        const project = projects.find(p =>
          p.name.toLowerCase().replace(/\s+/g, '-') === projectSlug
        );
        const projectName = project?.name || projectSlug;

        await answerCallbackQuery(callback_query_id, `✅ Lié à "${projectName}"`);
        res.json({ success: true, action: 'link_confirmed', project: projectName });
        break;
      }

      case 'cancel_link': {
        await answerCallbackQuery(callback_query_id, '❌ Liaison annulée');
        res.json({ success: true, action: 'link_cancelled' });
        break;
      }

      case 'confirm_project': {
        // L'utilisateur confirme la création d'un projet
        const [projectSlug, domain] = args;
        const projectName = projectSlug.replace(/-/g, ' ');

        // Exécuter la création via boucle agentic
        const context = buildContext(userId);
        const result = await runAgenticLoop(
          `Crée un projet ${domain} : ${projectName}`,
          context,
          userId
        );

        await answerCallbackQuery(callback_query_id, `📁 Projet "${projectName}" créé`);
        res.json({ success: true, action: 'project_created', reply: result.reply });
        break;
      }

      case 'cancel_project': {
        await answerCallbackQuery(callback_query_id, '❌ Création annulée');
        res.json({ success: true, action: 'project_cancelled' });
        break;
      }

      default:
        await answerCallbackQuery(callback_query_id, '❓ Action inconnue');
        res.json({ success: false, error: `Action inconnue: ${action}` });
    }
  } catch (error) {
    next(error);
  }
});

// GET /webhook/test - Test simple
router.get('/test', (_req, res) => {
  res.json({
    success: true,
    message: 'Webhook opérationnel avec boucle agentic (max 5 tours)',
    timestamp: new Date().toISOString(),
  });
});

export default router;
