import { CONFIG } from '../config/index.js';
import { mdToTelegramHtml } from './markdown-to-html.js';
import type { NotionTodo } from '../connectors/notion.js';
import { createTaskToken } from '../db/twa-task-tokens.js';
import { saveSandboxResult } from '../db/sandbox-results.js';

interface Button {
  text: string;
  data?: string;          // callback_data (bouton classique)
  web_app_url?: string;   // bouton Mini App Telegram
}

/**
 * Envoie un message Telegram avec des boutons inline.
 * Utilisé pour les propositions d'assemblage et de liaison de projets.
 *
 * @example
 * sendWithButtons(
 *   "🔗 Lier au projet Dossier APA maman ?",
 *   [[
 *     { text: "✅ Oui", data: "confirm_link:dossier-apa-maman" },
 *     { text: "❌ Non", data: "cancel_link" }
 *   ]]
 * );
 */
export async function sendWithButtons(text: string, buttons: Button[][], chatId?: string): Promise<any> {
  const url = `https://api.telegram.org/bot${CONFIG.telegramBotToken}/sendMessage`;

  const keyboard = {
    inline_keyboard: buttons.map(row =>
      row.map(btn => btn.web_app_url
        ? { text: btn.text, web_app: { url: btn.web_app_url } }
        : { text: btn.text, callback_data: btn.data }
      )
    )
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId || CONFIG.telegramChatId,
      text: mdToTelegramHtml(text),
      parse_mode: 'HTML',
      reply_markup: keyboard
    })
  });

  return response.json();
}

/**
 * Répond à un callback_query (après clic sur bouton) avec un message d'accusé.
 * Nécessaire pour effacer l'icône de chargement sur le bouton.
 */
export async function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${CONFIG.telegramBotToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text: text || '✅',
      show_alert: false
    })
  });
}


/**
 * Soumet un brouillon de mail à validation sur Telegram.
 * Si twaUrl fourni : bouton "Éditer" (Mini App) + Envoyer + Annuler.
 * Sinon : Envoyer + Annuler uniquement (flow Airtable).
 */
export async function sendMailDraftForApproval(params: {
  recordId:     string;
  sujet:        string;
  contenu:      string;
  contactName?: string;
  twaUrl?:      string;  // URL de l'éditeur TWA (optionnel)
}): Promise<void> {
  const destinataire = params.contactName ? `*À :* ${params.contactName}\n` : '';
  const apercu = params.contenu.length > 400
    ? params.contenu.substring(0, 400) + '...'
    : params.contenu;

  const text = `📧 *Brouillon mail — validation requise*\n\n${destinataire}*Objet :* ${params.sujet}\n\n${apercu}`;

  const rows: Button[][] = [];

  // Bouton d'édition TWA si disponible
  if (params.twaUrl) {
    rows.push([{ text: '✏️ Éditer le brouillon', web_app_url: params.twaUrl }]);
  }

  rows.push([
    { text: '✅ Envoyer', data: `confirm_mail:${params.recordId}` },
    { text: '❌ Annuler', data: `cancel_mail:${params.recordId}` }
  ]);

  await sendWithButtons(text, rows);
}

/**
 * Soumet un brouillon Gmail à validation.
 * Flow : TWA édition → confirm_gmail_draft → createGmailDraft.
 * tokenId = clé dans twa_tokens SQLite.
 */
export async function sendGmailDraftForApproval(params: {
  tokenId:      string;
  sujet:        string;
  contenu:      string;
  destinataire?: string;
  twaUrl:       string;
}): Promise<void> {
  const dest = params.destinataire ? `*À :* ${params.destinataire}\n` : '';
  const apercu = params.contenu.length > 400
    ? params.contenu.substring(0, 400) + '...'
    : params.contenu;

  const text = `📧 *Brouillon mail — validation requise*\n\n${dest}*Objet :* ${params.sujet}\n\n${apercu}`;

  await sendWithButtons(text, [
    [{ text: '✏️ Éditer le brouillon', web_app_url: params.twaUrl }],
    [
      { text: '✅ Envoyer via Gmail',  data: `confirm_gmail_draft:${params.tokenId}` },
      { text: '❌ Annuler',            data: `cancel_gmail_draft:${params.tokenId}` }
    ]
  ]);
}

// ─── Boutons contextuels post-action ─────────────────────────────────────────

/**
 * Envoie des boutons après la capture d'une idée / note.
 * Permet de garder, ignorer ou relier à un projet sans quitter Telegram.
 */
export async function sendIdeaButtons(notionId: string, title: string): Promise<void> {
  const preview = title.length > 40 ? title.substring(0, 40) + '…' : title;
  await sendWithButtons(
    `💡 *${preview}*\n_Que faire de cette idée ?_`,
    [[
      { text: '📌 Garder', data: `idea_keep:${notionId}` },
      { text: '🗑 Ignorer', data: `idea_dismiss:${notionId}` },
    ], [
      { text: '🔀 Relier à un projet', data: `idea_link:${notionId}` },
    ]]
  );
}

/**
 * Boutons post-création de tâche — supprimés à la demande utilisateur (2026-03-01).
 * Fonction conservée pour compatibilité des imports existants mais n'envoie rien.
 */
export async function sendTaskButtons(_notionId: string, _title: string): Promise<void> {
  // boutons ⚡ Urgent / 📅 Planifier supprimés
}

// ─── Todo list TWA ────────────────────────────────────────────────────────────

/**
 * Envoie un bouton "Ouvrir la liste" (Telegram Mini App) pour la todo list du matin.
 * Crée un token de session valide 8h et construit l'URL TWA.
 */
export async function sendTodoTwaButton(tasks: NotionTodo[]): Promise<void> {
  if (tasks.length === 0) return;

  const token = createTaskToken(tasks.map(t => t.id));
  const url = `https://nicolascarlatine.duckdns.org/dispatcher/twa/tasks?token=${token}`;

  const pending = tasks.filter(t => t.statut !== 'Archivé').length;
  const overdue = tasks.filter(t => {
    const today = new Date().toISOString().split('T')[0];
    return t.echeance && t.echeance < today && t.statut !== 'Archivé';
  }).length;

  const overdueStr = overdue > 0 ? `, ${overdue} en retard ⚠️` : '';
  const text = `📋 *Tes tâches du matin* (${pending} à faire${overdueStr})`;

  await sendWithButtons(text, [[
    { text: '📋 Ouvrir la liste', web_app_url: url }
  ]]);
}

/**
 * Envoie le résultat d'une mission sandbox avec des boutons pour le sauvegarder dans un projet Notion.
 */
export async function sendSandboxResultWithProjectButtons(
  jobId: string,
  description: string,
  output: string,
  projects: Array<{ id: number; name: string }>
): Promise<void> {
  // Sauvegarder le résultat dans SQLite (24h)
  saveSandboxResult(jobId, description, output);

  const preview = output.length > 1500 ? output.substring(0, 1500) + '\n…(tronqué)' : output;
  const text = `✅ *Mission sandbox terminée* \`${jobId}\`\n_${description}_\n\n\`\`\`\n${preview}\n\`\`\`\n\n💾 *Sauvegarder dans un projet Notion ?*`;

  const projectRows: Button[][] = projects.slice(0, 5).map(p => [{
    text: `📁 ${p.name}`,
    data: `sandbox_save_to_project:${p.id}:${jobId}`
  }]);
  projectRows.push([{ text: '✖ Ne pas sauvegarder', data: `sandbox_discard:${jobId}` }]);

  await sendWithButtons(text, projectRows, CONFIG.sandboxChatId);
}

/**
 * Notifie que la réponse sandbox a été tronquée et propose Continuer / Arrêter.
 * Le coût affiché est basé sur Claude Sonnet : ~$15/MTok output.
 */
export async function sendSandboxPausePrompt(sessionId: string, outputTokensSoFar: number): Promise<void> {
  const costEstimate = ((outputTokensSoFar / 1_000_000) * 15 * 0.92).toFixed(3); // USD → EUR approximatif
  await sendWithButtons(
    `⏸ *Sandbox — réponse tronquée*\n\n📊 Tokens output utilisés : *${outputTokensSoFar.toLocaleString('fr-FR')}*\n💶 Coût estimé jusqu'ici : ~${costEstimate} €\n\nContinuer avec *+32 000 tokens* supplémentaires ?`,
    [[
      { text: '▶️ Continuer (+2 000 tokens)', data: `continue_sandbox:${sessionId}` },
      { text: '⏹ Arrêter', data: `stop_sandbox:${sessionId}` },
    ]],
    CONFIG.sandboxChatId
  );
}

/**
 * Soumet un RDV à validation sur Telegram.
 * Confirmation → Airtable Journal créé + Outlook via automation.
 */
export async function sendRdvForApproval(params: {
  recordId:     string;
  titre:        string;
  rdvStart:     string;
  rdvEnd:       string;
  contactName?: string;
}): Promise<void> {
  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  };

  const contact = params.contactName ? `\n*Avec :* ${params.contactName}` : '';
  const text = `📅 *RDV à confirmer*\n\n*${params.titre}*\n🕐 ${formatDate(params.rdvStart)} → ${formatDate(params.rdvEnd)}${contact}\n\n_Création dans Airtable + Outlook après confirmation._`;

  await sendWithButtons(text, [[
    { text: '✅ Confirmer le RDV', data: `confirm_rdv:${params.recordId}` },
    { text: '❌ Annuler',          data: `cancel_rdv:${params.recordId}` }
  ]]);
}
