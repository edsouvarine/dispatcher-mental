import { Router } from 'express';
import { callLLM, type Message, type ContentBlock } from '../llm/client.js';
import { executeSingleTool } from '../llm/executor.js';
import { buildContext } from '../llm/context-builder.js';
import { saveFragment } from '../db/fragments.js';

const router = Router();

// Nombre maximum de tours dans la boucle agentic
const MAX_TURNS = 5;

/**
 * Boucle agentic principale
 * Compatible avec l'ancien endpoint /dispatch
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
    console.log(`[DISPATCH] Tour agentic #${turn}/${MAX_TURNS}`);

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
      console.log(`[DISPATCH] Boucle terminée après ${turn} tour(s)`);
      break;
    }

    // Le LLM veut utiliser des tools → les exécuter
    const toolResults: ContentBlock[] = [];
    
    for (const block of response.content) {
      if (block.type === 'tool_use') {
        const toolBlock = block as any;
        console.log(`[DISPATCH] → Tool: ${toolBlock.name}`, JSON.stringify(toolBlock.input).substring(0, 200));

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

        console.log(`[DISPATCH] ← Result: ${toolBlock.name}`, result.success ? '✅' : '❌');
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

    // Si c'est le dernier tour, on récupère quand même une réponse finale
    if (turn === MAX_TURNS) {
      console.warn(`[DISPATCH] Boucle agentic stoppée après ${MAX_TURNS} tours`);
      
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

router.post('/', async (req, res) => {
  try {
    const { message, userId, timestamp } = req.body;
    
    // Validation
    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Message is required',
        timestamp: new Date().toISOString()
      });
    }
    
    const user = userId || 'anonymous';
    const time = timestamp || new Date().toISOString();
    
    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_received',
      userId: user,
      messageLength: message.length,
      timestamp: time
    }));
    
    // Build context
    const context = buildContext(user);
    
    // === BOUCLE AGENTIC ===
    const result = await runAgenticLoop(message, context, user);
    
    // Save fragment
    const fragmentId = saveFragment({
      userId: user,
      messageText: message,
      parsedIntent: JSON.stringify(result.actions.map((a: {tool: string}) => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: (result.actions[0] as any)?.params?.domain || 'ambiguous',
      linkedProject: (result.actions.find((a: any) => a.params?.project) as any)?.params?.project || null
    });
    
    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_completed',
      fragmentId,
      actionsCount: result.actions.length,
      turns: result.turns,
      userId: user
    }));
    
    res.json({
      reply: result.reply,
      actions: result.actions,
      turns: result.turns,
      timestamp: new Date().toISOString()
    });
    
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'dispatch_error',
      error: err.message,
      stack: err.stack
    }));
    
    res.status(500).json({
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
