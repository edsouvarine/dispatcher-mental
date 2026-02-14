import { Router } from 'express';
import { z } from 'zod';
import { callLLM } from '../llm/client.js';
import { executeToolCalls } from '../llm/executor.js';
import { buildContext } from '../llm/context-builder.js';
import { saveFragment } from '../db/fragments.js';
import type { Domain } from '../types/index.js';

const router = Router();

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

    console.log(`📩 Message reçu: "${message.text.substring(0, 100)}"`);

    // Build context
    const context = buildContext(message.from);

    // Call LLM
    const llmResponse = await callLLM(message.text, context);

    // Execute tools
    const result = await executeToolCalls(llmResponse, message.from);

    // Save fragment
    const fragmentId = saveFragment({
      userId: message.from,
      messageText: message.text,
      parsedIntent: JSON.stringify(result.actions.map((a: {tool: string}) => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: (result.actions[0] as any)?.params?.domain || 'ambiguous',
      linkedProject: (result.actions.find((a: any) => a.params?.project) as any)?.params?.project || null
    });

    console.log(`✅ Dispatch terminé - Fragment ${fragmentId}`);

    // Build enriched reply with action confirmation
    const enrichedReply = buildConfirmationReply(result.reply, result.actions, fragmentId);

    res.json({
      success: true,
      data: {
        messageId: message.id,
        reply: enrichedReply,
        actions: result.actions,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /webhook/test - Test simple
router.get('/test', (_req, res) => {
  res.json({
    success: true,
    message: 'Webhook opérationnel',
    timestamp: new Date().toISOString(),
  });
});

export default router;
