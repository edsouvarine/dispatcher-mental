import dayjs from 'dayjs';
import { getActiveProjects } from '../db/projects.js';
import { getRecentFragments, getLastFragmentDate } from '../db/fragments.js';
import { getPendingRemindersForUser } from '../db/reminders.js';
import { getSummaries } from '../db/summaries.js';
import { canSendAlert, logAlert, cleanOldAlerts } from '../db/heartbeat-log.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { CONFIG } from '../config/index.js';

const HEARTBEAT_INTERVAL = 60 * 60 * 1000; // 1 heure
const ACTIVE_HOURS_START = 8;
const ACTIVE_HOURS_END = 20;

interface Alert {
  type: string;
  key: string;
  cooldownHours: number;
  message: string;
}

export function startHeartbeat() {
  setInterval(async () => {
    const now = dayjs();
    const hour = now.hour();

    // Ne pas déranger en dehors des heures actives
    if (hour < ACTIVE_HOURS_START || hour >= ACTIVE_HOURS_END) {
      return;
    }

    await runHeartbeatChecks();
  }, HEARTBEAT_INTERVAL);

  console.log(`[HEARTBEAT] Started (hourly, ${ACTIVE_HOURS_START}h-${ACTIVE_HOURS_END}h)`);
}

async function runHeartbeatChecks() {
  try {
    // Nettoyer les vieux logs une fois par cycle
    cleanOldAlerts();

    const alerts: Alert[] = [];

    // Check 1 : Projets inactifs depuis > 5 jours
    const projectAlerts = checkInactiveProjects();
    alerts.push(...projectAlerts);

    // Check 2 : Rappels en retard (trigger_at passé, non envoyé)
    const reminderAlerts = checkOverdueReminders();
    alerts.push(...reminderAlerts);

    // Check 3 : Patterns et suggestions (LLM-driven, 2x/jour seulement)
    const patternAlerts = await checkPatternsWithLLM();
    alerts.push(...patternAlerts);

    // Envoyer les alertes (max 2 par cycle pour ne pas spammer)
    const alertsToSend = alerts.slice(0, 2);
    for (const alert of alertsToSend) {
      if (canSendAlert(alert.type, alert.key, alert.cooldownHours)) {
        await sendTelegramMessage(alert.message);
        logAlert(alert.type, alert.key);
        console.log(`[HEARTBEAT] Alert sent: ${alert.type}/${alert.key}`);
      }
    }
  } catch (err) {
    console.error('[HEARTBEAT] Check failed:', err.message);
  }
}

/**
 * Check 1 : Projets actifs sans activité récente
 * Coût : 0 (SQLite seulement)
 */
function checkInactiveProjects(): Alert[] {
  const alerts: Alert[] = [];
  const projects = getActiveProjects();

  for (const project of projects) {
    const lastActivity = getLastFragmentDate(project.name);

    if (!lastActivity) continue; // Projet jamais mentionné, pas d'alerte

    const daysSince = dayjs().diff(dayjs(lastActivity), 'day');

    if (daysSince >= 5) {
      alerts.push({
        type: 'inactive_project',
        key: `project:${project.name}`,
        cooldownHours: 72, // Ne pas re-alerter avant 3 jours
        message: `💤 *Projet silencieux*\n\nLe projet *${project.name}* n'a pas eu d'activité depuis ${daysSince} jours (dernière : ${dayjs(lastActivity).format('DD/MM')}).\n\nTu veux qu'on fasse le point dessus ?`
      });
    }
  }

  return alerts;
}

/**
 * Check 2 : Rappels en retard non traités
 * Coût : 0 (SQLite seulement)
 */
function checkOverdueReminders(): Alert[] {
  const alerts: Alert[] = [];
  const pending = getPendingRemindersForUser('nico');
  const now = dayjs();

  for (const reminder of pending) {
    const triggerDate = dayjs(reminder.trigger_at);
    const hoursOverdue = now.diff(triggerDate, 'hour');

    // Rappel en retard de plus de 2h
    if (hoursOverdue >= 2) {
      alerts.push({
        type: 'overdue_reminder',
        key: `reminder:${reminder.id}`,
        cooldownHours: 12,
        message: `⚠️ *Rappel en retard*\n\n"${reminder.message}" était prévu ${triggerDate.format('DD/MM à HH:mm')} (il y a ${hoursOverdue}h).\n\nC'est fait ou tu veux que je reprogramme ?`
      });
    }
  }

  return alerts;
}

/**
 * Check 3 : Détection de patterns par le LLM
 * Coût : 1 appel Haiku (~$0.001)
 * Fréquence : 2x/jour seulement (10h et 15h)
 */
async function checkPatternsWithLLM(): Promise<Alert[]> {
  // Ne faire cette vérification qu'à 10h et 15h
  const hour = dayjs().hour();
  if (hour !== 10 && hour !== 15) {
    return [];
  }

  if (!canSendAlert('pattern_check', 'daily', 8)) {
    return [];
  }

  try {
    const fragments = getRecentFragments('nico', 30);
    const weeklySummaries = getSummaries('weekly', 2);
    const projects = getActiveProjects();

    const prompt = `Analyse l'activité récente de Nico et détecte s'il y a quelque chose de proactif à signaler.

FRAGMENTS RÉCENTS (dernières 48h) :
${fragments.slice(0, 15).map(f =>
  `- [${f.created_at}] "${f.message_text}" (${f.domain || '?'})${f.linked_project ? ` [${f.linked_project}]` : ''}`
).join('\n') || 'Aucun'}

RÉSUMÉS DERNIÈRES SEMAINES :
${weeklySummaries.map(s => `${s.period_start}: ${s.content}`).join('\n') || 'Pas encore de résumé'}

PROJETS ACTIFS :
${projects.map(p => `- ${p.name} (${p.domain})`).join('\n')}

JOUR ACTUEL : ${dayjs().format('dddd DD MMMM YYYY, HH:mm')}

RÈGLES :
- Détecte les patterns récurrents (ex: "chaque mardi il commande chez Pomona")
- Signale si un pattern habituel n'a PAS été suivi aujourd'hui
- Détecte les tâches qui semblent bloquées ou oubliées
- NE signale RIEN si tout semble normal (répondre "RIEN")
- Sois très sélectif : mieux vaut ne rien dire que de déranger pour rien

Si quelque chose mérite attention, réponds au format :
ALERTE: [message court pour Telegram, max 3 lignes, avec emoji pertinent]

Si rien à signaler :
RIEN`;

    const response = await callLLM(prompt, '', {
      model: CONFIG.dispatcherModel,
      maxTokens: 200,
      tools: [],
      systemPrompt: 'Tu analyses des patterns d\'activité. Sois très sélectif : ne signale que ce qui est vraiment utile. Préfère RIEN au spam.'
    });

    logAlert('pattern_check', 'daily'); // Cooldown même si RIEN

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock && textBlock.text.trim().startsWith('ALERTE:')) {
      const message = textBlock.text.replace('ALERTE:', '').trim();
      return [{
        type: 'pattern',
        key: `pattern:${dayjs().format('YYYY-MM-DD-HH')}`,
        cooldownHours: 8,
        message: message
      }];
    }

    return [];
  } catch (err) {
    console.error('[HEARTBEAT] Pattern check failed:', err.message);
    return [];
  }
}

// Fonction pour forcer les checks (pour tests)
export async function forceHeartbeatChecks(): Promise<{ alertsFound: number; alertsSent: number }> {
  const alerts: Alert[] = [];

  alerts.push(...checkInactiveProjects());
  alerts.push(...checkOverdueReminders());

  let sent = 0;
  for (const alert of alerts.slice(0, 2)) {
    if (canSendAlert(alert.type, alert.key, alert.cooldownHours)) {
      await sendTelegramMessage(alert.message);
      logAlert(alert.type, alert.key);
      sent++;
    }
  }

  return { alertsFound: alerts.length, alertsSent: sent };
}
