import { Router } from 'express';
import { z } from 'zod';
import { buildContext } from '../llm/context-builder.js';
import { runAgenticLoop } from '../llm/agentic-loop.js';
import { saveFragment } from '../db/fragments.js';
import { answerCallbackQuery, sendSandboxPausePrompt, sendWithButtons, sendIdeaButtons, sendTaskButtons } from '../telegram/inline-buttons.js';
import { getTwaToken, markTwaTokenUsed, deleteTwaToken } from '../db/twa-tokens.js';
import { createGmailDraft } from '../connectors/google-mail.js';
import { getActiveProjects } from '../db/projects.js';
import { triggerMailSend, triggerRdvCreate, deleteRecord } from '../connectors/airtable.js';
import { getSandboxResult } from '../db/sandbox-results.js';
import { appendToProjectPage } from '../connectors/notion.js';
import { sendTelegramMessage, sendSandboxMessage } from '../telegram/sender.js';
import { transcribePhotoFromTelegram } from '../telegram/vision.js';
import { getSandboxSession, updateSandboxSessionStatus, updateSandboxSessionForResume } from '../db/sandbox-sessions.js';
import { readTodos, archiveNotionPage } from '../connectors/notion.js';
import { callLLM } from '../llm/client.js';
import { CONFIG } from '../config/index.js';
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

      case 'sandbox_save_to_project': {
        const [projectIdStr, jobId] = args;
        const sandboxResult = getSandboxResult(jobId);
        if (!sandboxResult) {
          await answerCallbackQuery(callback_query_id, '❌ Résultat expiré (24h)');
          return res.json({ success: false, error: 'Résultat sandbox expiré' });
        }
        const projects = getActiveProjects() as any[];
        const project = projects.find(p => String(p.id) === projectIdStr);
        if (!project?.notion_page_id) {
          await answerCallbackQuery(callback_query_id, '❌ Projet sans page Notion');
          return res.json({ success: false, error: 'Page Notion non trouvée pour ce projet' });
        }
        const content = `Mission sandbox \`${jobId}\` — ${sandboxResult.description}\n\n${sandboxResult.output.substring(0, 2000)}`;
        await appendToProjectPage(project.notion_page_id, content, 'journal');
        await answerCallbackQuery(callback_query_id, `✅ Sauvegardé dans "${project.name}"`);
        await sendSandboxMessage(`📋 Résultat sandbox sauvegardé dans *${project.name}* (section Journal)`);
        res.json({ success: true, action: 'sandbox_saved', project: project.name });
        break;
      }

      case 'sandbox_discard': {
        await answerCallbackQuery(callback_query_id, '✖ Non sauvegardé');
        res.json({ success: true, action: 'sandbox_discarded' });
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

            // Si la réponse partielle contient des tool_use sans résultat (tronqués),
            // ajouter des tool_result vides pour satisfaire l'API Anthropic
            const toolUseBlocks = partialResponse.filter((b: any) => b.type === 'tool_use');
            const toolResultBlocks = toolUseBlocks.map((b: any) => ({
              type: 'tool_result',
              tool_use_id: b.id,
              content: '[Réponse tronquée — continuation demandée]',
              is_error: false,
            }));

            messages.push({ role: 'assistant', content: partialResponse });
            if (toolResultBlocks.length > 0) {
              messages.push({ role: 'user', content: toolResultBlocks });
            }
            messages.push({ role: 'user', content: 'Continue la mission depuis là où tu t\'es arrêté. Génère le script complet pour remplir le CERFA.' });

            const response = await callLLM(messages, '', {
              model: session.model,
              maxTokens: CONFIG.agenticMaxOutputTokens,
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
              await sendSandboxMessage(reply || '✅ Réponse complète.');
            }
          } catch (err: any) {
            console.error('[sandbox-resume] Error:', err.message);
            await sendSandboxMessage(`❌ Erreur lors de la reprise sandbox : ${err.message}`);
          }
        });
        break;
      }

      case 'stop_sandbox': {
        const sessionId = args[0];
        if (sessionId) updateSandboxSessionStatus(sessionId, 'stopped');
        await answerCallbackQuery(callback_query_id, '⏹ Analyse arrêtée');
        await sendSandboxMessage('⏹ Analyse sandbox arrêtée.');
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

// GET /webhook/todos - Envoie le bouton TWA de la todo list à la demande
router.get('/todos', async (_req, res, next) => {
  try {
    const { sendTodoTwaButton } = await import('../telegram/inline-buttons.js');
    const todos = await readTodos({ filter: 'pending', limit: 10 });
    if (todos.length === 0) {
      return res.json({ success: true, message: 'Aucune tâche en cours' });
    }
    await sendTodoTwaButton(todos);
    res.json({ success: true, count: todos.length });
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
