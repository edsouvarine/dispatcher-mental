import { Router } from 'express';
import { buildContext } from '../llm/context-builder.js';
import { runAgenticLoop } from '../llm/agentic-loop.js';
import { saveFragment } from '../db/fragments.js';
import { sendTelegramMessage } from '../telegram/sender.js';

const router = Router();

interface WhatsAppMessage {
  sender: string;
  text: string;
  ts: string;
}

// POST /webhook/whatsapp — reçoit un batch de messages d'un groupe WhatsApp
router.post('/', async (req, res, next) => {
  try {
    const { groupName, messages, from } = req.body as {
      groupId?: string;
      groupName: string;
      messages: WhatsAppMessage[];
      from?: string;
    };

    if (!messages || messages.length === 0) {
      return res.json({ success: true, skipped: true, reason: 'no_messages' });
    }

    const userId = from || 'nico';

    console.log(JSON.stringify({
      level: 'info',
      event: 'whatsapp_received',
      groupName,
      messageCount: messages.length,
      userId,
    }));

    // Formater les messages pour le LLM
    const messagesText = messages
      .map(m => {
        const time = m.ts.split('T')[1]?.substring(0, 5) || '';
        return `  [${time}] ${m.sender} : ${m.text}`;
      })
      .join('\n');

    // Message synthétique envoyé à la boucle agentic
    const syntheticMessage =
      `[WhatsApp — groupe "${groupName}"]\n` +
      `Nouveaux messages reçus :\n${messagesText}\n\n` +
      `Analyse ces messages. Y a-t-il des actions à faire ` +
      `(confirmer présence, noter un match, apporter quelque chose, accompagner) ? ` +
      `Si oui, crée les tâches ou événements appropriés. ` +
      `Si rien à faire, ne crée rien et réponds juste "RAS".`;

    // Contexte et boucle agentic
    const context = await buildContext(userId);
    const result = await runAgenticLoop(syntheticMessage, context, userId);

    // Sauvegarder en fragment
    const fragmentId = saveFragment({
      userId,
      messageText: `[WhatsApp/${groupName}] ${messages.map(m => m.text).join(' | ').substring(0, 200)}`,
      parsedIntent: JSON.stringify(result.actions.map((a: any) => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: 'perso',
      linkedProject: null,
    });

    // Notifier sur Telegram uniquement si action prise (pas "RAS")
    const isRAS = !result.reply || result.reply.trim().toUpperCase().startsWith('RAS');
    if (!isRAS && result.actions.length > 0) {
      const notification =
        `📱 *WhatsApp — ${groupName}*\n\n${result.reply}`;
      await sendTelegramMessage(notification);
    }

    console.log(JSON.stringify({
      level: 'info',
      event: 'whatsapp_processed',
      groupName,
      actionsCount: result.actions.length,
      notified: !isRAS,
      fragmentId,
    }));

    res.json({
      success: true,
      actions: result.actions,
      reply: result.reply,
      notified: !isRAS,
    });

  } catch (error) {
    next(error);
  }
});

export default router;
