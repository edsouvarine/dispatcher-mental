# Référence — Ajouts au system prompt et tools.js pour Phase 5

Ce fichier documente les **ajouts progressifs** au system prompt et à la liste des tools.
Chaque séquence ajoute ses propres tools et instructions — ce fichier sert de référence globale.

## Ajouts tools.js par séquence

### Séquence 02 — Les 10 tools de base
1. `create_task`
2. `create_event`
3. `draft_email`
4. `save_note`
5. `link_to_project`
6. `ask_clarification`
7. `set_reminder`
8. `create_project`
9. `add_to_notion`
10. `search_notion`

### Séquence 08b — Lecture emails (+2 = 12 tools)
11. `read_emails`
12. `search_emails`

### Séquence 17 — Lecture tâches (+2 = 14 tools)
13. `read_tasks`
14. `update_task`

### Séquence 18 — Lecture calendrier (+1 = 15 tools)
15. `read_calendar`

### Séquence 19 — Recherche web (+1 = 16 tools)
16. `web_search`

## Ajouts au system prompt par séquence

Les instructions suivantes sont **ajoutées** au prompt de base (séquence 02) au fur et à mesure.

### Séquence 08b — Triage mail
```
TRIAGE ET LECTURE MAIL :
- Si on te demande de trier/vérifier/lire les mails → utilise read_emails
- Classe par urgence : 🔴 URGENT, 🟡 À TRAITER, ⚪ INFORMATIF
- Base-toi sur les projets actifs et la mémoire pour contextualiser
- Pour chaque mail urgent, propose UNE action concrète
- Ne rédige JAMAIS de réponse sans validation explicite
- Si un mail concerne un projet connu, signale le lien avec 🔗
```

### Séquence 11 — Puzzle Assembler
```
DÉTECTION DE LIENS :
- Quand un message semble lié à un fragment récent, signale avec 🔗
- "ça", "le truc", "ce dont on a parlé" → regarde les fragments récents
- Si 2+ messages en 30 min sur le même sujet → propose create_project
- search_notion AVANT d'agir si référence à du contenu perso passé
```

### Séquence 17 — Suivi tâches
```
SUIVI DES TÂCHES :
- "Qu'est-ce qui est en retard ?" → read_tasks(filter=overdue)
- "C'est fait pour [tâche]" → read_tasks pour trouver → update_task(status=fait)
- Propose un suivi quand une tâche est terminée
- Boucle agentic : read_tasks → identifier → update_task → proposer suivi
```

### Séquence 18 — Lecture calendrier
```
LECTURE CALENDRIER :
- "J'ai quoi aujourd'hui ?" → read_calendar(domain=all, range=today)
- "Je suis libre quand ?" → read_calendar → analyser créneaux libres
PLANIFICATION INTELLIGENTE :
- Si pas d'heure précisée → read_calendar d'abord → proposer créneau
- Si heure précisée → créer directement, sauf conflit détecté
```

### Séquence 19 — Recherche web
```
RECHERCHE WEB :
- Questions réglementation, fournisseurs, infos pratiques → web_search
- Après recherche : résumer + citer sources + proposer de sauvegarder
- Ne cherche PAS si tu connais la réponse avec confiance
```

## Structure finale de src/llm/executor.js

L'executor.js grandit progressivement. Voici l'ordre des cases dans le switch à la fin de toutes les séquences :

```javascript
export async function executeSingleTool(toolName, params, userId) {
  try {
    switch (toolName) {
      // ── Phase 1 ──
      case 'ask_clarification':   // Séq 02 — mock → reste tel quel (pas de connecteur)
      case 'set_reminder':        // Séq 05 — connecté SQLite
      
      // ── Phase 2 écriture ──
      case 'create_task':         // Séq 06/06b — Airtable (pro) / Notion (perso)
      case 'save_note':           // Séq 06/06b — Airtable (pro) / Notion inbox (perso)
      case 'link_to_project':     // Séq 06 — Airtable
      case 'create_project':      // Séq 06 — SQLite + optionnel
      case 'add_to_notion':       // Séq 06b — Notion 7 bases
      case 'search_notion':       // Séq 06b — Notion search
      case 'create_event':        // Séq 07/09 — Outlook (pro) / Google (perso)
      case 'draft_email':         // Séq 08/10 + Séq 12 routing Sonnet — Outlook (pro) / Gmail (perso)
      
      // ── Phase 5 lecture ──
      case 'read_emails':         // Séq 08b — Outlook (pro) / Gmail (perso)
      case 'search_emails':       // Séq 08b — Outlook (pro) / Gmail (perso)
      case 'read_tasks':          // Séq 17 — Airtable (pro) / Notion (perso) / both
      case 'update_task':         // Séq 17 — Airtable (pro) / Notion (perso)
      case 'read_calendar':       // Séq 18 — Outlook (pro) / Google (perso) / both
      case 'web_search':          // Séq 19 — Brave Search

      default:
        return { success: false, error: `Tool inconnu: ${toolName}` };
    }
  } catch (err) {
    console.error(`[TOOL] Error executing ${toolName}:`, err.message);
    return { success: false, error: err.message };
  }
}
```

## Structure finale du projet

```
dispatcher-mental/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── .env
├── data/                          # Volume SQLite (gitignored)
│   └── dispatcher.db
└── src/
    ├── config.js
    ├── index.js                   # Express + init DB + démarrage crons
    │
    ├── routes/
    │   └── dispatch.js            # POST /dispatch (boucle agentic)
    │
    ├── llm/
    │   ├── client.js              # callLLM(input, options)
    │   ├── tools.js               # 16 tools
    │   ├── system-prompt.js       # Prompt complet
    │   ├── context-builder.js     # Contexte 3 échelles + projets + Notion
    │   └── executor.js            # executeSingleTool() — 16 cases
    │
    ├── db/
    │   ├── init.js                # Création 5 tables
    │   ├── fragments.js           # CRUD fragments
    │   ├── projects.js            # CRUD projets
    │   ├── reminders.js           # CRUD rappels
    │   ├── summaries.js           # CRUD résumés (séq 14)
    │   └── heartbeat-log.js       # Anti-spam heartbeats (séq 15)
    │
    ├── connectors/
    │   ├── airtable.js            # Tâches + notes pro (R/W)
    │   ├── notion.js              # Second cerveau perso (R/W)
    │   ├── msgraph-auth.js        # Auth Microsoft
    │   ├── msgraph-calendar.js    # Outlook Calendar (R/W)
    │   ├── msgraph-mail.js        # Outlook Mail (R/W)
    │   ├── google-auth.js         # Auth Google
    │   ├── google-calendar.js     # Google Calendar (R/W)
    │   ├── google-mail.js         # Gmail (R/W)
    │   └── brave-search.js        # Recherche web
    │
    ├── telegram/
    │   ├── sender.js              # Envoi messages Telegram
    │   └── inline-buttons.js      # Boutons de validation (séq 11)
    │
    ├── cron/
    │   ├── reminder-checker.js    # Toutes les 5 min
    │   ├── daily-synthesis.js     # 19h00
    │   ├── morning-briefing.js    # 07h30
    │   ├── memory-compressor.js   # Lundi 6h + 1er du mois
    │   └── heartbeat.js           # Toutes les heures 8h-20h
    │
    └── utils/
        └── dates.js               # resolveDate()
```
