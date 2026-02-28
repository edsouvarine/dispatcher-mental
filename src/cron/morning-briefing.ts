/**
 * Séquence 20 — BRIEFING DU MATIN
 * Cron à 7h30 : résumé automatique de la journée
 */

import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { sendTodoList } from '../telegram/inline-buttons.js';
import { getGoogleEvents } from '../connectors/google-calendar.js';
import { getGmailEmails } from '../connectors/google-mail.js';
import { readTodos } from '../connectors/notion.js';
import { getPendingReminders } from '../db/reminders.js';
import { saveTodoMessage } from '../db/todo-messages.js';
import { CONFIG } from '../config/index.js';
import dayjs from 'dayjs';
import 'dayjs/locale/fr.js';

dayjs.locale('fr');

let intervalId: NodeJS.Timeout | null = null;

export function startMorningBriefing() {
  if (intervalId) {
    console.log(JSON.stringify({
      level: 'warn',
      event: 'morning_briefing_already_started'
    }));
    return;
  }

  console.log(JSON.stringify({
    level: 'info',
    event: 'morning_briefing_scheduled',
    time: '07:30'
  }));

  intervalId = setInterval(async () => {
    const now = new Date();
    // Déclencher à 7h30
    if (now.getHours() === 7 && now.getMinutes() === 30) {
      await generateAndSendBriefing('nico');
    }
  }, 60 * 1000); // check toutes les minutes
}

export function stopMorningBriefing() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log(JSON.stringify({
      level: 'info',
      event: 'morning_briefing_stopped'
    }));
  }
}

export async function generateAndSendBriefing(userId: string) {
  try {
    const today = dayjs().startOf('day');
    const endOfDay = today.endOf('day');
    const todayStr = today.format('dddd D MMMM YYYY');

    console.log(JSON.stringify({
      level: 'info',
      event: 'morning_briefing_start',
      date: todayStr
    }));

    // ── 1. CALENDRIER ──────────────────────────────────
    let googleEvents: any[] = [];

    try {
      if (CONFIG.googleRefreshToken) {
        googleEvents = await getGoogleEvents({
          startDate: today.toISOString(),
          endDate: endOfDay.toISOString()
        });
      }
    } catch (err: any) {
      console.error('[BRIEFING] Google Calendar error:', err.message);
    }

    const allEvents = googleEvents
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    // ── 2. MAILS NON LUS ──────────────────────────────
    let gmailUnread: any[] = [];

    try {
      if (CONFIG.googleRefreshToken) {
        gmailUnread = await getGmailEmails({ filter: 'unread', limit: 5 });
      }
    } catch (err: any) {
      console.error('[BRIEFING] Gmail error:', err.message);
    }

    // ── 3. TÂCHES ──────────────────────────────────────
    let todayTasks: any[] = [];
    let overdueTasks: any[] = [];

    try {
      if (CONFIG.notionApiKey) {
        todayTasks   = await readTodos({ filter: 'today',   limit: 10 });
        overdueTasks = await readTodos({ filter: 'overdue', limit: 10 });
      }
    } catch (err: any) {
      console.error('[BRIEFING] Notion Todo error:', err.message);
    }

    // ── 4. RAPPELS ─────────────────────────────────────
    const reminders = getPendingReminders();
    const todayReminders = reminders.filter((r: any) => {
      return dayjs(r.trigger_at).isSame(today, 'day');
    });

    // ── 5. CONSTRUIRE LE PROMPT ────────────────────────
    const briefingPrompt = buildBriefingPrompt({
      todayStr,
      allEvents,
      gmailUnread,
      todayTasks,
      overdueTasks,
      todayReminders
    });

    const response = await callLLM(briefingPrompt, '', {
      model: CONFIG.dispatcherModel,
      maxTokens: 800,
      tools: [],
      systemPrompt: 'Tu génères des briefings matinaux ultra-concis pour Telegram. Format Markdown. Pas de bavardage. Max 15 lignes.'
    });

    const textBlock = response.content.find((b: any) => b.type === 'text') as { text: string } | undefined;
    if (textBlock) {
      await sendTelegramMessage(textBlock.text);

      // Message 2 — Todo list interactive (tâches du jour + en retard)
      const interactiveTasks = [...overdueTasks, ...todayTasks];
      if (interactiveTasks.length > 0) {
        const sent = await sendTodoList(interactiveTasks);
        if (sent) {
          saveTodoMessage(sent.messageId, interactiveTasks.map(t => t.id));
        }
      }

      console.log(JSON.stringify({
        level: 'info',
        event: 'morning_briefing_sent',
        eventsCount: allEvents.length,
        emailsCount: gmailUnread.length,
        tasksCount: todayTasks.length + overdueTasks.length
      }));
    }

  } catch (err: any) {
    console.error('[BRIEFING] Failed:', err.message);
    // En cas d'erreur critique, envoyer un briefing minimal
    try {
      await sendTelegramMessage('☀️ *Briefing du matin*\n\n⚠️ Erreur lors de la génération du briefing complet. Vérifie les logs.');
    } catch (_) {}
  }
}

interface BriefingData {
  todayStr: string;
  allEvents: any[];
  gmailUnread: any[];
  todayTasks: any[];
  overdueTasks: any[];
  todayReminders: any[];
}

function buildBriefingPrompt(data: BriefingData): string {
  const { todayStr, allEvents, gmailUnread, todayTasks, overdueTasks, todayReminders } = data;

  const eventsText = allEvents.map(e => {
    const start = dayjs(e.start).format('HH:mm');
    const end = dayjs(e.end).format('HH:mm');
    const location = e.location ? ` @ ${e.location}` : '';
    return `- ${start}-${end} : ${e.title}${location}`;
  }).join('\n') || 'Aucun événement';

  const gmailMailsText = gmailUnread.slice(0, 5).map(m =>
    `  • ${m.fromName || m.from} : "${m.subject}"`
  ).join('\n') || '  Aucun';

  // Résumé compact uniquement — le détail est dans la liste interactive (message 2)
  const hasInteractiveTasks = todayTasks.length + overdueTasks.length > 0;
  const todayTasksText = hasInteractiveTasks
    ? `${todayTasks.length} tâche(s) du jour, ${overdueTasks.length} en retard → voir liste interactive ci-dessous`
    : 'Aucune tâche — tout est à jour 👏';

  const overdueText = overdueTasks.length > 0
    ? `${overdueTasks.length} tâche(s) en retard (voir liste interactive)`
    : 'Aucune — tout est à jour 👏';

  const remindersText = todayReminders.map(r =>
    `- ${dayjs(r.trigger_at).format('HH:mm')} : ${r.message}`
  ).join('\n') || 'Aucun rappel';

  return `Génère un briefing matinal concis pour Nico. C'est ${todayStr}.

AGENDA DU JOUR (${allEvents.length} événements) :
${eventsText}

MAILS NON LUS Gmail (${gmailUnread.length}) :
${gmailMailsText}

TÂCHES DU JOUR (${todayTasks.length}) :
${todayTasksText}

TÂCHES EN RETARD (${overdueTasks.length}) :
${overdueText}

RAPPELS AUJOURD'HUI (${todayReminders.length}) :
${remindersText}

FORMAT ATTENDU :
☀️ *Briefing du [jour]*

📅 *Agenda* (X événements)
[liste chronologique, emojis selon type : 📞 appel, 🤝 réunion, 🏥 rdv santé, etc.]

📬 *Mails* (X non lus)
[Résumé ultra-concis. Signaler si mail potentiellement urgent avec 🔴]

📋 *Tâches* (X à faire, Y en retard)
[UNE SEULE ligne de résumé. Ne liste PAS les tâches individuellement — elles apparaissent dans la liste interactive juste en dessous. Indique juste le compte et si urgent avec ⚠️.]

⏰ *Rappels*
[Rappels du jour]

💡 *Focus suggéré*
[1 phrase : suggestion de priorité pour la journée basée sur les données]

RÈGLES :
- Sois TRÈS concis (max 12 lignes, Nico lit ça en 30 secondes sur son téléphone)
- Pas de blabla, que de l'info actionnable
- Pour les tâches : UNE ligne de résumé MAX (ex: "3 à faire, 1 en retard ⚠️") — NE PAS lister les titres individuels
- La liste détaillée des tâches arrive dans le message interactif juste après, inutile de la répéter
- Si aucune tâche, ne mentionne pas la section
- La suggestion de focus doit être concrète et basée sur les données`;
}
