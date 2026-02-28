import { Router } from 'express';
import { z } from 'zod';
import { buildContext } from '../llm/context-builder.js';
import { runAgenticLoop } from '../llm/agentic-loop.js';
import { saveFragment, saveEmbedding } from '../db/fragments.js';
import { answerCallbackQuery, sendSandboxPausePrompt, sendWithButtons, editTodoMessage, sendTodoList, sendIdeaButtons, sendTaskButtons } from '../telegram/inline-buttons.js';
import { getTwaToken, markTwaTokenUsed, deleteTwaToken } from '../db/twa-tokens.js';
import { createGmailDraft } from '../connectors/google-mail.js';
import { getActiveProjects } from '../db/projects.js';
import { triggerMailSend, triggerRdvCreate, deleteRecord } from '../connectors/airtable.js';
import { getEmbedding } from '../connectors/ollama.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { transcribePhotoFromTelegram } from '../telegram/vision.js';
import { getSandboxSession, updateSandboxSessionStatus, updateSandboxSessionForResume } from '../db/sandbox-sessions.js';
import { getTodoMessageByTaskId, saveTodoMessage } from '../db/todo-messages.js';
import { getTodoById, updateTodo, readTodos, archiveNotionPage } from '../connectors/notion.js';
import { callLLM } from '../llm/client.js';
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

    // === VISION : transcription photo manuscrite ===
    let messageText = message.text;
    if (message.metadata?.photoFileId) {
      await sendTelegramMessage('📷 Lecture de ta note…');
      try {
        const caption = message.text !== 'photo' ? message.text : undefined;
        messageText = await transcribePhotoFromTelegram(message.metadata.photoFileId, caption);
        console.log(JSON.stringify({ level: 'info', event: 'vision_transcribed', chars: messageText.length }));
        // Afficher la transcription avant traitement pour que l'utilisateur sache ce qui a été lu
        await sendTelegramMessage(`📝 _Note lue :_\n"${messageText}"\n\n⚙️ Traitement en cours…`);
      } catch (err: any) {
        console.log(JSON.stringify({ level: 'warn', event: 'vision_error', error: err.message }));
        // fallback : utiliser la légende ou un texte par défaut
        messageText = message.text !== 'photo' ? message.text : 'Note (transcription échouée)';
        await sendTelegramMessage('⚠️ Impossible de lire la note. Utilisation de la légende.');
      }
    }

    // Build context
    const context = await buildContext(message.from, messageText);

    // === BOUCLE AGENTIC ===
    const result = await runAgenticLoop(messageText, context, message.from);

    // Session sandbox en pause → les boutons ont déjà été envoyés sur Telegram
    if (result.paused_for_continuation) {
      const fragmentId = saveFragment({
        userId: message.from,
        messageText: messageText,
        parsedIntent: JSON.stringify(result.actions.map((a: {tool: string}) => a.tool)),
        actionsTaken: JSON.stringify(result.actions),
        domain: 'ambiguous',
        linkedProject: null
      });
      console.log(JSON.stringify({
        level: 'info',
        event: 'sandbox_session_paused',
        fragmentId,
        sessionId: result.sessionId,
        userId: message.from
      }));
      return res.json({
        success: true,
        data: {
          messageId: message.id,
          reply: '⏸ Analyse sandbox en pause — boutons envoyés sur Telegram.',
          actions: result.actions,
          turns: result.turns,
          timestamp: new Date().toISOString(),
        }
      });
    }

    // Save fragment avec toutes les actions
    const fragmentId = saveFragment({
      userId: message.from,
      messageText: messageText,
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

    res.json({
      success: true,
      data: {
        messageId: message.id,
        reply: result.reply || '✅ Actions traitées',
        actions: result.actions,
        turns: result.turns,
        timestamp: new Date().toISOString(),
      },
      _meta: {
        model: result.model,
        taskType: result.taskType,
      },
    });

    // Boutons contextuels post-action (fire-and-forget, hors réponse HTTP)
    void sendContextualButtons(result.actions);
  } catch (error) {
    const isOverloaded = error instanceof Error && (
      error.message.includes('529') || error.message.toLowerCase().includes('overloaded')
    );
    if (isOverloaded) {
      sendTelegramMessage('⚠️ Claude est surchargé en ce moment. Je n\'ai pas pu traiter ton message — renvoie-le dans quelques minutes.').catch(() => {});
    }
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
        const context = await buildContext(userId);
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

      case 'confirm_mail': {
        // L'utilisateur valide l'envoi du brouillon mail
        const recordId = args[0];
        if (!recordId) {
          await answerCallbackQuery(callback_query_id, '❌ ID manquant');
          return res.json({ success: false, error: 'record_id manquant' });
        }
        await triggerMailSend(recordId);
        await answerCallbackQuery(callback_query_id, '✅ Mail envoyé via Outlook !');
        res.json({ success: true, action: 'mail_sent', recordId });
        break;
      }

      case 'cancel_mail': {
        // L'utilisateur annule — supprimer le brouillon Airtable
        const recordId = args[0];
        if (recordId) await deleteRecord(recordId);
        await answerCallbackQuery(callback_query_id, '❌ Brouillon annulé');
        res.json({ success: true, action: 'mail_cancelled' });
        break;
      }

      case 'confirm_rdv': {
        // L'utilisateur confirme la création du RDV (Airtable + Outlook)
        const recordId = args[0];
        if (!recordId) {
          await answerCallbackQuery(callback_query_id, '❌ ID manquant');
          return res.json({ success: false, error: 'record_id manquant' });
        }
        await triggerRdvCreate(recordId);
        await answerCallbackQuery(callback_query_id, '✅ RDV créé dans Airtable + Outlook !');
        res.json({ success: true, action: 'rdv_created', recordId });
        break;
      }

      case 'cancel_rdv': {
        // L'utilisateur annule le RDV — supprimer le draft Airtable
        const recordId = args[0];
        if (recordId) await deleteRecord(recordId);
        await answerCallbackQuery(callback_query_id, '❌ RDV annulé');
        res.json({ success: true, action: 'rdv_cancelled' });
        break;
      }

      case 'idea_keep': {
        await answerCallbackQuery(callback_query_id, '📌 Idée conservée !');
        res.json({ success: true, action: 'idea_kept' });
        break;
      }

      case 'idea_dismiss': {
        const notionId = args[0];
        if (notionId) await archiveNotionPage(notionId);
        await answerCallbackQuery(callback_query_id, '🗑 Idée ignorée');
        res.json({ success: true, action: 'idea_dismissed' });
        break;
      }

      case 'idea_link': {
        const notionId = args[0];
        const projects = getActiveProjects() as any[];

        if (projects.length === 0) {
          await answerCallbackQuery(callback_query_id, '❌ Aucun projet actif');
          return res.json({ success: false });
        }

        // Envoyer une liste de projets à choisir (max 8)
        const projectButtons = projects.slice(0, 8).map(p => [{
          text: `📁 ${p.name}`,
          data: `idea_link_to:${p.id}:${notionId}`
        }]);

        await answerCallbackQuery(callback_query_id, '🔀 Choisis un projet');
        await sendWithButtons('🔀 *Relier à quel projet ?*', projectButtons);
        res.json({ success: true, action: 'idea_link_prompted' });
        break;
      }

      case 'idea_link_to': {
        const [projectId, notionId] = args;
        const projects = getActiveProjects() as any[];
        const project = projects.find(p => String(p.id) === projectId);
        const projectName = project?.name || projectId;

        // Ajouter le lien en SQLite (linked_project sur le dernier fragment)
        await answerCallbackQuery(callback_query_id, `✅ Liée à "${projectName}"`);
        await sendTelegramMessage(`🔀 Idée reliée au projet *${projectName}*`);
        res.json({ success: true, action: 'idea_linked', project: projectName });
        break;
      }

      case 'task_urgent': {
        const notionId = args[0];
        if (notionId) await updateTodo(notionId, { statut: 'Prioritaire' });
        await answerCallbackQuery(callback_query_id, '⚡ Marquée prioritaire !');
        res.json({ success: true, action: 'task_urgent_set' });
        break;
      }

      case 'task_schedule': {
        const notionId = args[0];
        await answerCallbackQuery(callback_query_id, '📅 Quelle date ?');
        // Envoyer un prompt pour que l'utilisateur réponde avec la date
        // Le dispatcher aura le contexte via les fragments récents
        await sendTelegramMessage(
          `📅 Pour quelle date cette tâche ?\n_Réponds directement (ex : "lundi", "demain", "3 mars")_`,
        );
        res.json({ success: true, action: 'task_schedule_prompted', notionId });
        break;
      }

      case 'todo_toggle': {
        const taskId = args[0];
        if (!taskId) {
          await answerCallbackQuery(callback_query_id, '❌ ID tâche manquant');
          return res.json({ success: false });
        }

        // Retrouver le message Telegram contenant cette tâche
        const todoMsg = getTodoMessageByTaskId(taskId);
        if (!todoMsg) {
          await answerCallbackQuery(callback_query_id, '❌ Message introuvable');
          return res.json({ success: false });
        }

        // Statut actuel de la tâche dans Notion
        const currentTask = await getTodoById(taskId);
        if (!currentTask) {
          await answerCallbackQuery(callback_query_id, '❌ Tâche introuvable dans Notion');
          return res.json({ success: false });
        }

        // Toggle : pending → Archivé, Archivé → À faire
        const wasDone = currentTask.statut === 'Archivé';
        const newStatus = wasDone ? 'À faire' : 'Archivé';
        await updateTodo(taskId, { statut: newStatus });

        // Recharger toutes les tâches du message pour avoir l'état à jour
        const updatedTasks = await Promise.all(
          todoMsg.taskIds.map(id => getTodoById(id))
        );
        const validTasks = updatedTasks.filter((t): t is NonNullable<typeof t> => t !== null);

        // Mettre à jour les boutons en place (☐ ↔ ☑)
        await editTodoMessage(todoMsg.telegramMessageId, validTasks);

        // Répondre silencieusement
        await answerCallbackQuery(callback_query_id, wasDone ? '↩ Remise à faire' : '✅ Archivée !');
        res.json({ success: true, action: 'todo_toggled', newStatus });
        break;
      }

      case 'continue_sandbox': {
        const sessionId = args[0];
        const session = getSandboxSession(sessionId);

        if (!session || session.status !== 'paused') {
          await answerCallbackQuery(callback_query_id, '❌ Session introuvable ou déjà terminée');
          return res.json({ success: false, error: 'session not found or not paused' });
        }

        await answerCallbackQuery(callback_query_id, '▶️ Reprise en cours...');
        res.json({ success: true, action: 'sandbox_resuming' });

        // Reprise asynchrone pour ne pas bloquer la réponse HTTP
        setImmediate(async () => {
          try {
            const messages = JSON.parse(session.messagesJson);
            const partialResponse = JSON.parse(session.partialResponseJson);

            // Ajouter la réponse partielle + instruction de continuation
            messages.push({ role: 'assistant', content: partialResponse });
            messages.push({ role: 'user', content: 'Continue ta réponse depuis là où tu t\'es arrêté.' });

            const response = await callLLM(messages, '', {
              model: session.model,
              maxTokens: 2048,
              taskType: session.taskType,
            });

            const textBlocks = response.content.filter((b: any) => b.type === 'text');
            const reply = textBlocks.map((b: any) => b.text).join('\n');
            const newTotalTokens = session.totalOutputTokens + (response.usage?.output_tokens ?? 0);

            if (response.stop_reason === 'max_tokens') {
              // Toujours tronqué → mettre à jour la session et reproposer
              updateSandboxSessionForResume(
                sessionId,
                JSON.stringify(messages),
                JSON.stringify(response.content),
                newTotalTokens
              );
              await sendSandboxPausePrompt(sessionId, newTotalTokens);
            } else {
              updateSandboxSessionStatus(sessionId, 'completed');
              await sendTelegramMessage(reply || '✅ Réponse complète.');
            }
          } catch (err: any) {
            console.error('[sandbox-resume] Error:', err.message);
            await sendTelegramMessage(`❌ Erreur lors de la reprise sandbox : ${err.message}`);
          }
        });
        break;
      }

      case 'stop_sandbox': {
        const sessionId = args[0];
        if (sessionId) updateSandboxSessionStatus(sessionId, 'stopped');
        await answerCallbackQuery(callback_query_id, '⏹ Analyse arrêtée');
        await sendTelegramMessage('⏹ Analyse sandbox arrêtée.');
        res.json({ success: true, action: 'sandbox_stopped' });
        break;
      }

      case 'confirm_gmail_draft': {
        // Récupère le brouillon depuis le token (potentiellement modifié via TWA)
        const tokenId = args[0];
        if (!tokenId) {
          await answerCallbackQuery(callback_query_id, '❌ Token manquant');
          return res.json({ success: false, error: 'token manquant' });
        }

        const draft = getTwaToken(tokenId);
        if (!draft) {
          await answerCallbackQuery(callback_query_id, '❌ Brouillon expiré ou déjà envoyé');
          return res.json({ success: false, error: 'token expiré ou introuvable' });
        }

        try {
          await createGmailDraft({
            to:      draft.destinataire || '',
            subject: draft.sujet,
            body:    draft.contenu,
          });
          markTwaTokenUsed(tokenId);
          await answerCallbackQuery(callback_query_id, '✅ Brouillon créé dans Gmail !');
          await sendTelegramMessage(`✅ Brouillon Gmail créé :\n*${draft.sujet}*\nDisponible dans ta boîte Gmail.`);
          res.json({ success: true, action: 'gmail_draft_created' });
        } catch (err: any) {
          await answerCallbackQuery(callback_query_id, '❌ Erreur Gmail');
          res.json({ success: false, error: err.message });
        }
        break;
      }

      case 'cancel_gmail_draft': {
        const tokenId = args[0];
        if (tokenId) deleteTwaToken(tokenId);
        await answerCallbackQuery(callback_query_id, '❌ Brouillon annulé');
        res.json({ success: true, action: 'gmail_draft_cancelled' });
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

/**
 * Envoie des boutons contextuels après certaines actions du dispatcher.
 * Appelé en fire-and-forget après la réponse HTTP.
 */
async function sendContextualButtons(actions: any[]): Promise<void> {
  for (const action of actions) {
    if (!action.result?.success || !action.result?.id || action.result?.mock) continue;

    const notionId: string = action.result.id;
    const title: string = action.params?.title || action.params?.titre || 'Sans titre';

    try {
      if (action.tool === 'add_to_notion' && action.params?.database === 'idees') {
        await sendIdeaButtons(notionId, title);
      } else if (action.tool === 'save_note') {
        await sendIdeaButtons(notionId, title);
      } else if (action.tool === 'create_task') {
        await sendTaskButtons(notionId, title);
      }
    } catch (err: any) {
      console.error(`[contextual-buttons] Error for ${action.tool}:`, err.message);
    }
  }
}

// GET /webhook/todos - Envoie la liste interactive des tâches à la demande
router.get('/todos', async (_req, res, next) => {
  try {
    const todos = await readTodos({ filter: 'pending', limit: 10 });
    if (todos.length === 0) {
      return res.json({ success: true, message: 'Aucune tâche en cours' });
    }
    const sent = await sendTodoList(todos);
    if (sent) {
      saveTodoMessage(sent.messageId, todos.map(t => t.id));
    }
    res.json({ success: true, count: todos.length, messageId: sent?.messageId });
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
