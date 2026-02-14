# Séquence 20 — BRIEFING DU MATIN

## Prérequis
- Séquence 08b terminée (lecture mails — Outlook + Gmail)
- Séquence 17 terminée (lecture tâches — Airtable + Notion)
- Séquence 18 terminée (lecture calendrier — Outlook + Google)
- Séquence 13 terminée (synthèse quotidienne à 19h)
- Séquence 14 terminée (mémoire persistante — résumés en base)
- Telegram sender fonctionnel (séquence 05)

## Mission
Chaque matin à 7h30, le bot envoie un briefing proactif sur Telegram qui combine : l'agenda du jour, les tâches urgentes/en retard, les mails non lus importants, et les rappels. Nico démarre sa journée informé. Combiné avec la synthèse de 19h, ça crée un cycle complet : **briefing matin** (ce qui t'attend) → **synthèse soir** (ce que tu as fait).

## Fichier à créer

```
src/
└── cron/
    └── morning-briefing.js
```

## Fichier à modifier

```
src/index.js    # Lancer le cron de briefing au démarrage
```

## Specs détaillées

### src/cron/morning-briefing.js

```javascript
import { getOutlookEvents } from '../connectors/msgraph-calendar.js';
import { getGoogleEvents } from '../connectors/google-calendar.js';
import { getOutlookEmails } from '../connectors/msgraph-mail.js';
import { getGmailEmails } from '../connectors/google-mail.js';
import { getTasks } from '../connectors/airtable.js';
import { getNotionTasks } from '../connectors/notion.js';
import { getPendingReminders } from '../db/reminders.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import dayjs from 'dayjs';

export function startMorningBriefing() {
  setInterval(async () => {
    const now = new Date();
    if (now.getHours() === 7 && now.getMinutes() === 30) {
      await generateAndSendBriefing();
    }
  }, 60 * 1000);

  console.log('[CRON] Morning briefing scheduled for 07:30');
}

async function generateAndSendBriefing() {
  try {
    const today = dayjs().startOf('day');
    const endOfDay = today.endOf('day');
    const todayStr = today.format('YYYY-MM-DD');

    // ── 1. CALENDRIER ──────────────────────────────────
    let outlookEvents = [];
    let googleEvents = [];
    try {
      outlookEvents = await getOutlookEvents({
        startDate: today.toISOString(),
        endDate: endOfDay.toISOString()
      });
    } catch (err) {
      console.error('[BRIEFING] Outlook Calendar error:', err.message);
    }

    try {
      googleEvents = await getGoogleEvents({
        startDate: today.toISOString(),
        endDate: endOfDay.toISOString()
      });
    } catch (err) {
      console.error('[BRIEFING] Google Calendar error:', err.message);
    }

    const allEvents = [...outlookEvents, ...googleEvents]
      .sort((a, b) => new Date(a.start) - new Date(b.start));

    // ── 2. MAILS NON LUS ──────────────────────────────
    let outlookUnread = [];
    let gmailUnread = [];
    try {
      outlookUnread = await getOutlookEmails({ filter: 'unread', limit: 10 });
    } catch (err) {
      console.error('[BRIEFING] Outlook Mail error:', err.message);
    }

    try {
      gmailUnread = await getGmailEmails({ filter: 'unread', limit: 5 });
    } catch (err) {
      console.error('[BRIEFING] Gmail error:', err.message);
    }

    // ── 3. TÂCHES ──────────────────────────────────────
    let todayTasks = [];
    let overdueTasks = [];
    try {
      todayTasks = await getTasks({ filter: 'today', limit: 10 });
    } catch (err) {
      console.error('[BRIEFING] Airtable today tasks error:', err.message);
    }

    try {
      overdueTasks = await getTasks({ filter: 'overdue', limit: 10 });
    } catch (err) {
      console.error('[BRIEFING] Airtable overdue tasks error:', err.message);
    }

    let notionTasks = [];
    try {
      notionTasks = await getNotionTasks({ filter: 'pending', limit: 5 });
    } catch (err) {
      console.error('[BRIEFING] Notion tasks error:', err.message);
    }

    // ── 4. RAPPELS ─────────────────────────────────────
    const reminders = getPendingReminders();
    const todayReminders = reminders.filter(r => {
      return dayjs(r.trigger_at).isSame(today, 'day');
    });

    // ── 5. CONSTRUIRE LE PROMPT ────────────────────────
    const briefingPrompt = `
Génère un briefing matinal concis pour Nico. C'est ${dayjs().locale('fr').format('dddd D MMMM YYYY')}.

AGENDA DU JOUR (${allEvents.length} événements) :
${allEvents.map(e => {
  const start = dayjs(e.start).format('HH:mm');
  const end = dayjs(e.end).format('HH:mm');
  const source = e.source === 'outlook' ? 'pro' : 'perso';
  return `- ${start}-${end} : ${e.title} (${source})${e.location ? ` @ ${e.location}` : ''}`;
}).join('\n') || 'Aucun événement'}

MAILS NON LUS :
- Outlook (pro) : ${outlookUnread.length} non lus
${outlookUnread.slice(0, 5).map(m => `  • ${m.fromName || m.from} : "${m.subject}"`).join('\n') || '  Aucun'}
- Gmail (perso) : ${gmailUnread.length} non lus
${gmailUnread.slice(0, 3).map(m => `  • ${m.fromName || m.from} : "${m.subject}"`).join('\n') || '  Aucun'}

TÂCHES DU JOUR (${todayTasks.length}) :
${todayTasks.map(t => `- ${t.title}${t.project ? ` [${t.project}]` : ''} (${t.priority})`).join('\n') || 'Aucune tâche deadline aujourd\'hui'}

TÂCHES EN RETARD (${overdueTasks.length}) :
${overdueTasks.map(t => `- ${t.title} — deadline ${t.due_date} (${dayjs().diff(dayjs(t.due_date), 'day')}j de retard)`).join('\n') || 'Aucune — tout est à jour 👏'}

TÂCHES PERSO (Notion) :
${notionTasks.slice(0, 3).map(t => `- ${t.title}`).join('\n') || 'Aucune'}

RAPPELS AUJOURD'HUI (${todayReminders.length}) :
${todayReminders.map(r => `- ${dayjs(r.trigger_at).format('HH:mm')} : ${r.message}`).join('\n') || 'Aucun rappel'}

FORMAT ATTENDU :
☀️ *Briefing du [jour]*

📅 *Agenda* (X événements)
[liste chronologique, emojis selon type : 📞 appel, 🤝 réunion, 🏥 rdv santé, etc.]

📬 *Mails* (X non lus)
[Résumé ultra-concis. Signaler si mail potentiellement urgent avec 🔴]

📋 *Tâches*
[Tâches du jour + en retard si il y en a, avec ⚠️ pour les retards]

⏰ *Rappels*
[Rappels du jour]

💡 *Focus suggéré*
[1 phrase : suggestion de priorité pour la journée basée sur les données]

RÈGLES :
- Sois TRÈS concis (max 15 lignes, Nico lit ça en 30 secondes sur son téléphone)
- Pas de blabla, que de l'info actionnable
- Si aucune tâche en retard, ne mentionne pas la section
- La suggestion de focus doit être concrète et basée sur les données
`;

    const response = await callLLM(briefingPrompt, {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 600,
      tools: [],
      systemPrompt: 'Tu génères des briefings matinaux ultra-concis pour Telegram. Format Markdown. Pas de bavardage.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      await sendTelegramMessage(textBlock.text);
      console.log('[BRIEFING] Morning briefing sent');
    }

  } catch (err) {
    console.error('[BRIEFING] Failed:', err.message);
    // En cas d'erreur critique, envoyer un briefing minimal
    try {
      await sendTelegramMessage('☀️ *Briefing du matin*\n\n⚠️ Erreur lors de la génération du briefing complet. Vérifie les logs.');
    } catch (_) {}
  }
}

// Exporter pour pouvoir tester manuellement via endpoint
export { generateAndSendBriefing };
```

### Modification de src/index.js

Ajouter au démarrage :

```javascript
import { startMorningBriefing } from './cron/morning-briefing.js';
startMorningBriefing();
```

### Endpoint de test (optionnel mais recommandé)

Ajouter dans les routes :

```javascript
// GET /briefing → déclenche le briefing manuellement (pour test)
app.get('/briefing', async (req, res) => {
  try {
    await generateAndSendBriefing();
    res.json({ status: 'sent' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
```

## Exemple de résultat sur Telegram

```
☀️ *Briefing du lundi 16 juin*

📅 *Agenda* (4 événements)
📞 09:00 Appel Pomona
🤝 11:00 Réunion équipe cuisine
🏥 14:00 RDV dentiste
📞 16:00 Point Marie planning

📬 *Mails* (6 non lus pro, 2 perso)
🔴 Mutualia : "Documents manquants — deadline mercredi"
• Pomona : confirmation commande
• Transgourmet : grille tarifaire
• 3 newsletters

📋 *Tâches*
• Commander barquettes alu (aujourd'hui)
⚠️ Relancer Transgourmet facture (+3j retard)

⏰ 10:30 — Rappel vérifier livraison

💡 *Focus* : Répondre à Mutualia en priorité (deadline dans 2 jours)
```

## Résilience

Le briefing est conçu pour être **résilient** — si un service est indisponible, le briefing s'envoie quand même avec les données disponibles :

```
Outlook Calendar  ❌ timeout → section agenda : "Outlook indisponible"
Google Calendar   ✅         → événements perso affichés
Airtable          ✅         → tâches affichées
Gmail             ❌ erreur  → section mails : "Gmail indisponible"
```

Chaque appel est dans son propre try/catch. Le briefing arrive toujours, même partiellement.

## Cycle journalier complet

```
07:30  ☀️ Briefing matin     → ce qui t'attend
       ↓
       Journée de travail    → messages Telegram → bot dispatche
       ↓
19:00  📊 Synthèse soir      → ce que tu as fait
       ↓
       Sauvegarde résumé     → mémoire persistante (séquence 14)
```

## Coût additionnel

- 1 appel Haiku/jour × ~1500 tokens (prompt riche) = ~$0.0004/jour
- **~$0.01/mois** — négligeable

Le vrai coût c'est les appels API (MS Graph, Google, Airtable) mais ils sont tous gratuits dans leurs tiers respectifs.

## Ajouts dans le 00-INDEX.md

Mettre à jour la section Crons :

```
Cron                │ Fréquence             │ Séquence
────────────────────┼───────────────────────┼──────────
Morning briefing    │ 07h30                 │ 20
Reminder checker    │ Toutes les 5 min      │ 05
Daily synthesis     │ 19h00                 │ 13 (modifié en 14)
Weekly compressor   │ Lundi 6h00            │ 14
Monthly compressor  │ 1er du mois 6h05      │ 14
Heartbeat checker   │ Toutes les heures     │ 15
                    │ (8h-20h seulement)    │
```

## Test de validation

```bash
docker compose up -d --build

# Test manuel via endpoint
curl http://localhost:3100/briefing
# → Recevoir le briefing complet sur Telegram

# Vérifier :
# - L'agenda combine Outlook + Google Calendar
# - Les mails non lus sont listés avec le plus urgent en 🔴
# - Les tâches en retard sont signalées avec ⚠️
# - Le focus suggéré est pertinent
# - Le message fait max 15 lignes, lisible en 30 secondes
# - Si un service est en erreur, le briefing arrive quand même

# Test résilience (couper un service)
# Mettre un faux MS_GRAPH_CLIENT_ID temporairement
# → Le briefing doit arriver avec les données dispo (sans Outlook)
```

## Ce que cette séquence produit
- Briefing proactif chaque matin à 7h30
- Combine 5 sources de données en un seul message Telegram
- Ultra-concis (30 secondes de lecture)
- Résilient (arrive même si un service est down)
- Complète le cycle avec la synthèse du soir
- **La Phase 5 est COMPLÈTE** — le Dispatcher est un assistant proactif complet
