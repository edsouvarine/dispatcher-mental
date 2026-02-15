import { CONFIG } from '../config/index.js';

interface Button {
  text: string;
  data: string;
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
      row.map(btn => ({
        text: btn.text,
        callback_data: btn.data
      }))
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
