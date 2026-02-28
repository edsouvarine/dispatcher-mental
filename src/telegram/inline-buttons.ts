import { CONFIG } from '../config/index.js';
import type { NotionTodo } from '../connectors/notion.js';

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
export async function sendWithButtons(text: string, buttons: Button[][]): Promise<any> {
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
      chat_id: CONFIG.telegramChatId,
      text,
      parse_mode: 'Markdown',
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
 * Propose de lier un message à un projet existant.
 * Appelé quand le LLM détecte une correspondance avec un projet.
 */
export async function proposeProjectLink(projectName: string, action: string): Promise<void> {
  const slug = projectName.toLowerCase().replace(/\s+/g, '-');
  await sendWithButtons(
    `🔗 Lier au projet *${projectName}* ?\n_${action}_`,
    [[
      { text: '✅ Oui, lier', data: `confirm_link:${slug}` },
      { text: '❌ Non', data: 'cancel_link' }
    ]]
  );
}

/**
 * Propose la création d'un projet quand plusieurs messages convergent.
 */
export async function proposeCreateProject(subject: string, domain: 'pro' | 'perso'): Promise<void> {
  const slug = subject.toLowerCase().replace(/\s+/g, '-');
  await sendWithButtons(
    `📁 Plusieurs messages sur *${subject}*.\nCréer un projet pour centraliser ?`,
    [[
      { text: '✅ Créer le projet', data: `confirm_project:${slug}:${domain}` },
      { text: '❌ Non merci', data: 'cancel_project' }
    ]]
  );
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
 * Envoie des boutons après la création d'une tâche.
 * Permet de la marquer urgente ou de planifier une date.
 */
export async function sendTaskButtons(notionId: string, title: string): Promise<void> {
  const preview = title.length > 40 ? title.substring(0, 40) + '…' : title;
  await sendWithButtons(
    `📝 *${preview}*\n_Ajustements rapides ?_`,
    [[
      { text: '⚡ Urgent', data: `task_urgent:${notionId}` },
      { text: '📅 Planifier', data: `task_schedule:${notionId}` },
    ]]
  );
}

// ─── Todo list interactive ────────────────────────────────────────────────────

/**
 * Met à jour uniquement le clavier inline d'un message existant (sans changer le texte).
 */
export async function editMessageReplyMarkup(messageId: number, buttons: Button[][]): Promise<void> {
  const keyboard = {
    inline_keyboard: buttons.map(row =>
      row.map(btn => btn.web_app_url
        ? { text: btn.text, web_app: { url: btn.web_app_url } }
        : { text: btn.text, callback_data: btn.data }
      )
    )
  };

  await fetch(`https://api.telegram.org/bot${CONFIG.telegramBotToken}/editMessageReplyMarkup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: CONFIG.telegramChatId,
      message_id: messageId,
      reply_markup: keyboard
    })
  });
}

/**
 * Construit le clavier inline depuis une liste de tâches.
 * Chaque tâche = 1 bouton pleine largeur.
 * ☐ = à faire, ☑ = archivée.
 */
function buildTodoKeyboard(todos: Pick<NotionTodo, 'id' | 'titre' | 'statut'>[]): Button[][] {
  const rows: Button[][] = todos.map(todo => {
    const done = todo.statut === 'Archivé';
    const icon = done ? '☑' : '☐';
    // Telegram limite le texte des boutons à ~64 chars
    const label = `${icon} ${todo.titre}`.substring(0, 62);
    return [{ text: label, data: `todo_toggle:${todo.id}` }];
  });
  return rows;
}

/**
 * Envoie la liste des tâches sous forme de message avec boutons inline.
 * Retourne le message_id Telegram pour pouvoir le mettre à jour ensuite.
 */
export async function sendTodoList(todos: NotionTodo[]): Promise<{ messageId: number } | null> {
  if (todos.length === 0) return null;

  const pending = todos.filter(t => t.statut !== 'Archivé').length;
  const done = todos.filter(t => t.statut === 'Archivé').length;
  const doneStr = done > 0 ? `, ${done} faite${done > 1 ? 's' : ''}` : '';
  const text = `📋 *Tes tâches* (${pending} à faire${doneStr})\n_Appuie sur une tâche pour la cocher_`;

  const keyboard = buildTodoKeyboard(todos);
  const result = await sendWithButtons(text, keyboard);

  if (result?.ok && result?.result?.message_id) {
    return { messageId: result.result.message_id };
  }
  return null;
}

/**
 * Met à jour les boutons du message todo en place (☐ → ☑ ou ☑ → ☐).
 * Appelé après chaque clic sur une tâche.
 */
export async function editTodoMessage(
  messageId: number,
  todos: Pick<NotionTodo, 'id' | 'titre' | 'statut'>[]
): Promise<void> {
  const keyboard = buildTodoKeyboard(todos);
  await editMessageReplyMarkup(messageId, keyboard);
}

/**
 * Notifie que la réponse sandbox a été tronquée et propose Continuer / Arrêter.
 * Le coût affiché est basé sur Claude Sonnet : ~$15/MTok output.
 */
export async function sendSandboxPausePrompt(sessionId: string, outputTokensSoFar: number): Promise<void> {
  const costEstimate = ((outputTokensSoFar / 1_000_000) * 15 * 0.92).toFixed(3); // USD → EUR approximatif
  await sendWithButtons(
    `⏸ *Sandbox — réponse tronquée*\n\n📊 Tokens output utilisés : *${outputTokensSoFar.toLocaleString('fr-FR')}*\n💶 Coût estimé jusqu'ici : ~${costEstimate} €\n\nContinuer avec *+2 000 tokens* supplémentaires ?`,
    [[
      { text: '▶️ Continuer (+2 000 tokens)', data: `continue_sandbox:${sessionId}` },
      { text: '⏹ Arrêter', data: `stop_sandbox:${sessionId}` },
    ]]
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
