# Séquence 13 — SYNTHÈSE QUOTIDIENNE

## Prérequis
- Phase 2 complète (tous les connecteurs, y compris Notion)
- Context Store SQLite fonctionnel (séquence 04)
- Telegram sender fonctionnel (séquence 05)

## Mission
Chaque soir à 19h, le bot envoie automatiquement un résumé de la journée sur Telegram. Ce résumé inclut les actions faites (Airtable + Notion + calendriers + mails), les rappels à venir, et des suggestions proactives.

## Fichier à créer

```
src/
└── cron/
    └── daily-synthesis.js
```

## Fichier à modifier

```
src/index.js    # Lancer le cron de synthèse au démarrage
```

## Specs détaillées

### src/cron/daily-synthesis.js

```javascript
import { getRecentFragments } from '../db/fragments.js';
import { getPendingReminders } from '../db/reminders.js';
import { getActiveProjects } from '../db/projects.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';

export function startDailySynthesis() {
  // Vérifier toutes les minutes si c'est 19h00
  setInterval(async () => {
    const now = new Date();
    // Déclencher à 19h00 (heure locale du serveur)
    if (now.getHours() === 19 && now.getMinutes() === 0) {
      await generateAndSendSynthesis();
    }
  }, 60 * 1000); // check toutes les minutes

  console.log('[CRON] Daily synthesis scheduled for 19:00');
}

async function generateAndSendSynthesis() {
  try {
    // Récupérer les données du jour
    const fragments = getRecentFragments('nico', 50); // tous les fragments du jour
    const todayFragments = fragments.filter(f => {
      const fDate = new Date(f.created_at);
      const today = new Date();
      return fDate.toDateString() === today.toDateString();
    });

    if (todayFragments.length === 0) {
      // Pas d'activité aujourd'hui, pas de synthèse
      return;
    }

    const reminders = getPendingReminders();
    const projects = getActiveProjects();

    // Compter les actions par type et service
    const actionCounts = { airtable: 0, notion: 0, outlook: 0, google: 0, reminder: 0, email: 0 };
    for (const f of todayFragments) {
      const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
      for (const a of actions) {
        if (a.tool === 'add_to_notion' || (a.tool === 'save_note' && a.params?.domain === 'perso')) actionCounts.notion++;
        if (a.tool === 'create_task' && a.params?.domain === 'pro') actionCounts.airtable++;
        if (a.tool === 'create_event' && a.params?.domain === 'pro') actionCounts.outlook++;
        if (a.tool === 'create_event' && a.params?.domain === 'perso') actionCounts.google++;
        if (a.tool === 'set_reminder') actionCounts.reminder++;
        if (a.tool === 'draft_email') actionCounts.email++;
      }
    }

    // Construire le prompt de synthèse
    const synthesisPrompt = `
Génère un résumé concis de la journée de Nico au format Telegram.

ACTIVITÉ DU JOUR (${todayFragments.length} messages) :
${todayFragments.map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  return `- "${f.message_text}" → ${actions.map(a => a.tool).join(', ') || 'aucune action'} (${f.domain || '?'})`;
}).join('\n')}

COMPTEURS :
- Tâches Airtable (pro) : ${actionCounts.airtable}
- Entrées Notion (perso) : ${actionCounts.notion}
- Événements Outlook (pro) : ${actionCounts.outlook}
- Événements Google (perso) : ${actionCounts.google}
- Brouillons mail : ${actionCounts.email}
- Rappels programmés : ${actionCounts.reminder}

RAPPELS EN ATTENTE :
${reminders.map(r => `- ${r.message} (${r.trigger_at})`).join('\n') || 'Aucun'}

PROJETS ACTIFS :
${projects.map(p => `- ${p.name} (${p.domain})`).join('\n')}

FORMAT ATTENDU :
📊 *Résumé du jour*

✅ X tâches pro (Airtable) + X entrées perso (Notion)
📅 X événements planifiés (Outlook/Google)
📧 X brouillons mail
⏰ X rappels programmés

💡 *Suggestions :*
- [suggestion basée sur l'activité, ex: projet pas touché depuis X jours]
- [suggestion perso si pertinent, ex: objectif Notion non revisité]

Sois concis. Max 10 lignes.
`;

    const response = await callLLM(synthesisPrompt, {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 512,
      tools: [],
      systemPrompt: 'Tu génères des résumés quotidiens concis pour Telegram. Utilise le formatage Markdown.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      await sendTelegramMessage(textBlock.text);
      console.log('[SYNTHESIS] Daily synthesis sent');
    }
  } catch (err) {
    console.error('[SYNTHESIS] Failed:', err.message);
  }
}

// Exporter pour utilisation en séquence 14 (sauvegarde en base)
export { generateAndSendSynthesis };
```

### Modification de src/index.js

Ajouter au démarrage :

```javascript
import { startDailySynthesis } from './cron/daily-synthesis.js';
startDailySynthesis();
```

## Exemple de résultat sur Telegram

```
📊 Résumé du jour

✅ 3 tâches pro (Airtable) + 2 entrées perso (Notion)
📅 2 événements planifiés
   - Appel Pomona (demain 10h) 📎 Outlook
   - RDV dentiste (jeudi 14h) 📎 Google
📧 1 brouillon mail (Outlook)
📝 1 entrée journal Notion
⏰ 1 rappel programmé (lundi 9h)

💡 Suggestions :
- Le projet Mutualia n'a pas eu d'activité depuis 5 jours
- Tu n'as pas mis à jour tes objectifs Notion cette semaine
```

## Test de validation

```bash
docker compose up -d --build

# Option 1 : Modifier temporairement l'heure de déclenchement pour tester

# Option 2 : Exposer un endpoint de test
# Ajouter dans routes :
#   GET /synthesis → appelle generateAndSendSynthesis() manuellement

curl http://localhost:3100/synthesis
# → Recevoir le résumé sur Telegram

# Vérifier :
# - Le résumé reflète l'activité réelle du jour (pro ET perso)
# - Les compteurs Airtable et Notion sont corrects
# - Le format est lisible sur Telegram
# - Si aucune activité, aucun message n'est envoyé
```

## Ce que cette séquence produit
- Résumé automatique chaque soir à 19h
- Compteurs distincts pro (Airtable/Outlook) et perso (Notion/Google)
- Suggestions proactives basées sur l'activité
- `generateAndSendSynthesis()` est exportée (sera enrichie en séquence 14 pour sauvegarder en base)
