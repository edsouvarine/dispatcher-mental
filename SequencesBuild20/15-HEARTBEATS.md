# Séquence 15 — HEARTBEATS PROACTIFS

## Prérequis
- Séquence 14 terminée (mémoire persistante opérationnelle)
- Context Store SQLite fonctionnel avec table `summaries`
- Telegram sender fonctionnel (séquence 05)
- Table `projects` renseignée avec les projets actifs

## Mission
Le bot ne se contente plus de répondre — il anticipe. Un cron intelligent tourne toutes les heures et détecte les situations qui méritent une alerte proactive : deadlines qui approchent, projets oubliés, routines manquées, tâches en attente depuis trop longtemps. Nico reçoit un message Telegram non sollicité quand c'est pertinent.

## Principe

```
Toutes les heures (8h-20h)
  ↓
Heartbeat Checker
  ├── Deadlines < 48h ?
  ├── Projet inactif > 5 jours ?
  ├── Routine habituelle manquée ?
  ├── Rappels oubliés / non traités ?
  └── Pattern détecté par le LLM ?
  ↓
Si pertinent → Message Telegram proactif
Si rien → Silence (pas de spam)
```

## Fichiers à créer

```
src/
├── cron/
│   └── heartbeat.js          # Boucle de vérification proactive
└── db/
    └── heartbeat-log.js      # Anti-spam : tracker les alertes envoyées
```

## Fichiers à modifier

```
src/db/init.js                # Nouvelle table heartbeat_log
src/db/fragments.js           # Nouvelle fonction getLastFragmentDate()
src/index.js                  # Lancer le cron heartbeat au démarrage
```

## Specs détaillées

### Modification de src/db/init.js

Ajouter la table `heartbeat_log` pour éviter le spam (ne pas renvoyer la même alerte) :

```sql
CREATE TABLE IF NOT EXISTS heartbeat_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_type TEXT NOT NULL,
  alert_key TEXT NOT NULL,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(alert_type, alert_key)
);

CREATE INDEX IF NOT EXISTS idx_heartbeat_recent ON heartbeat_log(sent_at DESC);
```

### src/db/heartbeat-log.js

```javascript
import Database from 'better-sqlite3';
import { config } from '../config.js';
import path from 'path';

const db = new Database(path.join(config.dataDir, 'dispatcher.db'));

/**
 * Vérifie si une alerte a déjà été envoyée récemment
 * @param {string} alertType - Type d'alerte (deadline, inactive_project, routine, etc.)
 * @param {string} alertKey - Clé unique (ex: "project:Mutualia", "reminder:42")
 * @param {number} cooldownHours - Ne pas renvoyer avant X heures (défaut 24h)
 * @returns {boolean} true si l'alerte peut être envoyée
 */
export function canSendAlert(alertType, alertKey, cooldownHours = 24) {
  const stmt = db.prepare(`
    SELECT sent_at FROM heartbeat_log
    WHERE alert_type = ? AND alert_key = ?
    AND sent_at > datetime('now', ?)
  `);
  const existing = stmt.get(alertType, alertKey, `-${cooldownHours} hours`);
  return !existing;
}

/**
 * Enregistre qu'une alerte a été envoyée
 */
export function logAlert(alertType, alertKey) {
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO heartbeat_log (alert_type, alert_key, sent_at)
    VALUES (?, ?, datetime('now'))
  `);
  stmt.run(alertType, alertKey);
}

/**
 * Nettoyer les vieux logs (> 30 jours)
 */
export function cleanOldAlerts() {
  const stmt = db.prepare(`
    DELETE FROM heartbeat_log WHERE sent_at < datetime('now', '-30 days')
  `);
  stmt.run();
}
```

### Modification de src/db/fragments.js

Ajouter une fonction pour récupérer la dernière activité d'un projet :

```javascript
export function getLastFragmentDate(projectName) {
  const stmt = db.prepare(`
    SELECT MAX(created_at) as last_activity FROM fragments
    WHERE linked_project = ?
  `);
  const result = stmt.get(projectName);
  return result?.last_activity || null;
}
```

### src/cron/heartbeat.js

```javascript
import dayjs from 'dayjs';
import { getActiveProjects } from '../db/projects.js';
import { getRecentFragments, getLastFragmentDate } from '../db/fragments.js';
import { getPendingReminders } from '../db/reminders.js';
import { getSummaries } from '../db/summaries.js';
import { canSendAlert, logAlert, cleanOldAlerts } from '../db/heartbeat-log.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';

const HEARTBEAT_INTERVAL = 60 * 60 * 1000; // 1 heure
const ACTIVE_HOURS_START = 8;
const ACTIVE_HOURS_END = 20;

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

    const alerts = [];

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
      if (canSendAlert(alert.type, alert.key, alert.cooldownHours || 24)) {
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
function checkInactiveProjects() {
  const alerts = [];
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
function checkOverdueReminders() {
  const alerts = [];
  const pending = getPendingReminders();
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
async function checkPatternsWithLLM() {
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

    const response = await callLLM(prompt, {
      model: 'claude-haiku-4-5-20251001',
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
```

### Modification de src/index.js

Ajouter le cron heartbeat au démarrage :

```javascript
import { startHeartbeat } from './cron/heartbeat.js';
startHeartbeat();
```

### Variables de configuration (optionnel)

Ajouter dans `.env` pour rendre les seuils configurables :

```env
HEARTBEAT_ACTIVE_START=8
HEARTBEAT_ACTIVE_END=20
HEARTBEAT_INACTIVE_PROJECT_DAYS=5
```

Et dans `config.js` :
```javascript
heartbeatActiveStart: parseInt(process.env.HEARTBEAT_ACTIVE_START || '8'),
heartbeatActiveEnd: parseInt(process.env.HEARTBEAT_ACTIVE_END || '20'),
heartbeatInactiveProjectDays: parseInt(process.env.HEARTBEAT_INACTIVE_PROJECT_DAYS || '5'),
```

## Anti-spam : 4 niveaux de protection

1. **Heures actives** : rien entre 20h et 8h
2. **Cooldown par alerte** : chaque type a son propre cooldown
   - Projet inactif : 72h (3 jours)
   - Rappel en retard : 12h
   - Pattern LLM : 8h
3. **Max 2 alertes par cycle** : même si 5 alertes sont détectées
4. **LLM sélectif** : le prompt demande explicitement "RIEN" si tout va bien

## Estimation coûts heartbeats

- Checks projets inactifs + rappels : **0** (SQLite seulement)
- Check patterns LLM : 2 appels Haiku/jour × ~800 tokens = ~$0.003/jour
- **Surcoût total : ~$0.10/mois** (négligeable)

## Exemples de messages proactifs sur Telegram

```
💤 Projet silencieux

Le projet Mutualia n'a pas eu d'activité depuis 8 jours
(dernière : 07/06).

Tu veux qu'on fasse le point dessus ?
```

```
⚠️ Rappel en retard

"Relancer Transgourmet pour l'avoir" était prévu 12/06 à 10:00
(il y a 5h).

C'est fait ou tu veux que je reprogramme ?
```

```
🔄 On est mardi — tu passes habituellement la commande
Pomona en début de semaine. C'est fait ?
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Simuler un projet inactif
sqlite3 data/dispatcher.db "
INSERT INTO fragments (user_id, message_text, domain, linked_project, created_at)
VALUES ('nico', 'Point Mutualia', 'pro', 'Mutualia', datetime('now', '-7 days'));
"

# Exposer un endpoint de test (ajouter temporairement dans routes) :
# GET /test-heartbeat → appelle runHeartbeatChecks() manuellement
curl http://localhost:3100/test-heartbeat
# → Recevoir sur Telegram : "💤 Le projet Mutualia n'a pas eu d'activité depuis 7 jours"

# Relancer immédiatement :
curl http://localhost:3100/test-heartbeat
# → Rien reçu (cooldown 72h actif)

# Test 2 : Simuler un rappel en retard
sqlite3 data/dispatcher.db "
INSERT INTO reminders (user_id, message, trigger_at, sent)
VALUES ('nico', 'Relancer Transgourmet', datetime('now', '-3 hours'), FALSE);
"
curl http://localhost:3100/test-heartbeat
# → Recevoir : "⚠️ Rappel en retard : Relancer Transgourmet..."

# Test 3 : Vérifier le log anti-spam
sqlite3 data/dispatcher.db "SELECT * FROM heartbeat_log ORDER BY sent_at DESC;"
# → Lignes avec alert_type, alert_key, sent_at

# Test 4 : Vérifier que rien ne se passe en dehors des heures actives
# Modifier temporairement ACTIVE_HOURS_START à une heure future
# → Aucun message envoyé
```

## Ce que cette séquence produit
- Alertes proactives envoyées sur Telegram sans action de l'utilisateur
- 3 types de checks : projets inactifs, rappels en retard, patterns LLM
- Système anti-spam robuste à 4 niveaux
- **La Phase 4 est COMPLÈTE** — le Dispatcher est proactif et mémorise

## Récapitulatif final du système complet (mis à jour)

```
Telegram message
  ↓
n8n webhook → POST /dispatch
  ↓
Context Builder (mémoire 3 échelles + projets + rappels)
  ├── 🔴 15 derniers fragments (24h)
  ├── 🟡 Résumés hebdomadaires (4 semaines)
  └── 🟢 Résumé mensuel (2 mois)
  ↓
LLM Haiku (analyse + choix tools)
  ↓
Executor (routing pro/perso)
  ├── create_task → Airtable
  ├── create_event → Outlook (pro) / Google Calendar (perso)
  ├── draft_email → Outlook (pro) / Gmail (perso)
  │   └── (Sonnet pour rédaction si besoin)
  ├── save_note → Airtable
  ├── link_to_project → Airtable
  ├── set_reminder → SQLite
  └── ask_clarification → Telegram
  ↓
Sauvegarde fragment (SQLite)
  ↓
Réponse Telegram

CRONS AUTOMATIQUES :
  ⏰ Rappels            → toutes les 5 min
  📊 Synthèse + save    → tous les jours 19h
  🗜️ Compression hebdo  → lundi 6h
  🗜️ Compression mois   → 1er du mois 6h05
  💓 Heartbeats          → toutes les heures (8h-20h)
     ├── Projets inactifs    (SQLite, cooldown 72h)
     ├── Rappels en retard   (SQLite, cooldown 12h)
     └── Patterns LLM        (Haiku, 2x/jour)
```
