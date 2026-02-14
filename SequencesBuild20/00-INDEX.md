# Dispatcher Mental — Index des séquences de build (COMPLET)

## Comment utiliser ces fichiers

Chaque fichier est une **mission autonome** à donner au builder (Kimi K2.5).
Les séquences doivent être exécutées dans l'ordre. Chaque fichier indique :

- Ce qui doit exister avant (prérequis)
- Ce qu'il faut construire
- Comment tester que c'est bon
- Ce que la séquence suivante attend

## Ordre d'exécution

```
PHASE 1 — Dispatcher Mental (le cœur)
  00-BOOTSTRAP.md           → Environnement, Docker, structure projet
  01-SQUELETTE.md           → Service Express + endpoint mock
  02-LLM-TOOLS.md           → Intégration LLM + définition des 16 tools
  02b-BOUCLE-AGENTIC.md     → Boucle agentic multi-tours (max 5)
  03-GATEWAY-TELEGRAM.md    → Workflow n8n Telegram ↔ Dispatcher
  04-CONTEXT-STORE.md       → SQLite + mémoire contextuelle
  05-RAPPELS.md             → Cron job rappels + envoi Telegram

PHASE 2 — Connecteurs écriture (les bras)
  06-AIRTABLE.md            → Tâches et notes pro dans Airtable
  06b-NOTION.md             → Second cerveau perso dans Notion
  07-OUTLOOK-CALENDAR.md    → Événements pro dans Outlook
  08-OUTLOOK-MAIL.md        → Brouillons pro dans Outlook
  09-GOOGLE-CALENDAR.md     → Événements perso dans Google Calendar
  10-GOOGLE-MAIL.md         → Brouillons perso dans Gmail

PHASE 3 — Intelligence (le cerveau évolué)
  11-PUZZLE-ASSEMBLER.md    → Détection de liens entre messages
  12-ROUTING-MODELE.md      → Haiku par défaut, Sonnet pour mails
  13-SYNTHESE.md            → Résumé quotidien automatique (19h)

PHASE 4 — Mémoire & Proactivité (le cerveau long terme)
  14-MEMOIRE-PERSISTANTE.md → Résumés compressés multi-échelles
  15-HEARTBEATS.md          → Alertes proactives intelligentes

PHASE 5 — Connecteurs lecture + Autonomie (les yeux et les jambes)
  17-LECTURE-TACHES.md      → Lire et mettre à jour tâches Airtable + Notion
  18-LECTURE-CALENDRIER.md  → Lire calendrier Outlook + Google
  08b-LECTURE-EMAILS.md     → Lire et trier mails Outlook + Gmail
  19-RECHERCHE-WEB.md       → Recherche web via Brave Search
  20-BRIEFING-MATIN.md      → Briefing proactif 7h30
```

## Les 16 tools (référence complète)

```
#   Tool              │ Action                          │ Pro                │ Perso
────┼──────────────────┼─────────────────────────────────┼────────────────────┼─────────────────
 1  │ create_task      │ Créer une tâche                 │ Airtable (Todo)    │ Notion (Inbox)
 2  │ create_event     │ Créer un événement calendrier   │ Outlook Calendar   │ Google Calendar
 3  │ draft_email      │ Créer un brouillon mail         │ Outlook Mail       │ Gmail
 4  │ save_note        │ Sauvegarder une note            │ Airtable (Notes)   │ Notion (Inbox)
 5  │ link_to_project  │ Lier un élément à un projet     │ Airtable           │ Notion / SQLite
 6  │ set_reminder     │ Programmer un rappel            │ SQLite + Telegram  │ SQLite + Telegram
 7  │ ask_clarification│ Demander une précision          │ Telegram           │ Telegram
 8  │ create_project   │ Créer un nouveau projet         │ SQLite + Airtable  │ SQLite + Notion
 9  │ add_to_notion    │ Ajouter au second cerveau       │ —                  │ Notion (7 bases)
10  │ search_notion    │ Chercher dans Notion            │ —                  │ Notion
11  │ read_emails      │ Lire mails non lus / récents    │ Outlook            │ Gmail
12  │ search_emails    │ Chercher un mail par mots-clés  │ Outlook            │ Gmail
13  │ read_tasks       │ Lire tâches en cours / retard   │ Airtable           │ Notion
14  │ update_task      │ Modifier statut/priorité/date   │ Airtable           │ Notion
15  │ read_calendar    │ Consulter l'agenda              │ Outlook Calendar   │ Google Calendar
16  │ web_search       │ Recherche internet              │ Brave Search       │ Brave Search
```

## Bases Notion (perso)

```
Base       │ Usage                          │ Exemples
───────────┼────────────────────────────────┼──────────────────────
inbox      │ Captures rapides, à trier      │ "Penser à...", tâches perso
journal    │ Réflexions, apprentissages     │ "Aujourd'hui j'ai réalisé..."
idees      │ Idées à explorer               │ "Et si on essayait..."
lectures   │ Articles, livres, podcasts     │ "Article intéressant sur..."
objectifs  │ Objectifs et suivi             │ "Mon objectif : courir 10km"
courses    │ Liste de courses               │ "Acheter du lait"
sante      │ RDV médicaux, notes santé      │ "RDV dentiste mardi"
```

## Tables SQLite (référence)

```
Table           │ Rôle                                    │ Séquence
────────────────┼─────────────────────────────────────────┼──────────
fragments       │ Messages reçus + actions exécutées      │ 04
projects        │ Projets actifs pro/perso                │ 04
reminders       │ Rappels programmés (cron 5min)          │ 04-05
summaries       │ Résumés daily/weekly/monthly            │ 14
heartbeat_log   │ Anti-spam alertes proactives            │ 15
```

## Crons automatiques (référence)

```
Cron                │ Heure/Fréquence        │ Source                    │ Séquence
────────────────────┼────────────────────────┼───────────────────────────┼──────────
Morning briefing    │ 07h30                  │ 5 APIs + SQLite → LLM    │ 20
Reminder checker    │ Toutes les 5 min       │ SQLite → Telegram        │ 05
Heartbeat checker   │ Toutes les heures      │ SQLite (+LLM 2x/jour)    │ 15
                    │ (8h-20h)              │ → Telegram               │
Daily synthesis     │ 19h00                  │ SQLite → LLM → Telegram  │ 13-14
                    │                        │ + save résumé en base     │
Weekly compressor   │ Lundi 6h00             │ Résumés daily → weekly    │ 14
Monthly compressor  │ 1er du mois 6h05       │ Résumés daily → monthly   │ 14
```

## Variables d'environnement (toutes séquences)

```env
# App
PORT=3100
DATA_DIR=/app/data

# LLM
DISPATCHER_MODEL=claude-haiku-4-5-20251001
REDACTION_MODEL=claude-sonnet-4-5-20250514
ANTHROPIC_API_KEY=sk-ant-...

# Telegram
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=987654321

# Airtable
AIRTABLE_API_KEY=pat...
AIRTABLE_BASE_ID=app...

# Notion
NOTION_API_KEY=ntn_...
NOTION_DB_INBOX=...
NOTION_DB_JOURNAL=...
NOTION_DB_IDEES=...
NOTION_DB_LECTURES=...
NOTION_DB_OBJECTIFS=...
NOTION_DB_COURSES=...
NOTION_DB_SANTE=...

# Microsoft Graph — PRO
MS_GRAPH_CLIENT_ID=...
MS_GRAPH_CLIENT_SECRET=...
MS_GRAPH_TENANT_ID=...

# Google — PERSO
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...

# Web Search
BRAVE_SEARCH_API_KEY=BSA...

# Heartbeats (optionnel, valeurs par défaut incluses)
HEARTBEAT_ACTIVE_START=8
HEARTBEAT_ACTIVE_END=20
HEARTBEAT_INACTIVE_PROJECT_DAYS=5
```

## Estimation coûts mensuels

```
Poste                        │ Coût/mois
─────────────────────────────┼──────────
Dispatch Haiku (~30/jour)    │ ~$0.10
Rédaction Sonnet (~2/jour)   │ ~$0.60
Mémoire (compression)        │ ~$0.20
Heartbeats (patterns LLM)    │ ~$0.10
Boucle agentic (tours supp.) │ ~$0.30
Briefing matin (Haiku/jour)  │ ~$0.01
Brave Search (gratuit)       │  $0.00
APIs (Graph, Google, Airtable│  $0.00
      Notion) — tiers gratuit│
─────────────────────────────┼──────────
TOTAL                        │ ~$1.30/mois
```

## Architecture finale

```
                    ┌──────────────────────────────────┐
                    │          CRONS PROACTIFS          │
                    │                                    │
                    │  07:30 ☀️ Briefing matin           │
                    │  toutes les heures 💓 Heartbeats   │
                    │  19:00 📊 Synthèse + save mémoire  │
                    │  lundi 6h 🗜️ Compression hebdo     │
                    │  1er du mois 🗜️ Compression mois   │
                    │  toutes les 5min ⏰ Rappels        │
                    └──────────┬───────────────────────┘
                               │ push Telegram
                               ▼
┌─────────┐     ┌─────────┐     ┌─────────────────────────┐
│Telegram │────▶│  n8n    │────▶│  POST /dispatch         │
│  Nico   │◀────│ webhook │◀────│  Dispatcher Mental      │
└─────────┘     └─────────┘     └────────┬────────────────┘
                                         │
                    ┌────────────────────┤
                    ▼                    ▼
         ┌──────────────────┐  ┌──────────────────────┐
         │ Context Builder  │  │   BOUCLE AGENTIC     │
         │                  │  │   (max 5 tours)      │
         │ 🔴 15 fragments  │  │                      │
         │ 🟡 4 résumés sem.│  │ LLM → tool → result  │
         │ 🟢 2 résumés mois│  │   ↓       ↓          │
         │ 📁 projets actifs│  │ LLM → tool → result  │
         │ ⏰ rappels       │  │   ↓                  │
         │ 📝 bases Notion  │  │ LLM → réponse finale │
         └──────────────────┘  └──────────┬───────────┘
                                          │
                        ┌─────────────────┼─────────────────┐
                        ▼                 ▼                 ▼
                ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
                │   ÉCRITURE   │ │   LECTURE     │ │   EXTERNE    │
                │              │ │               │ │              │
                │ create_task  │ │ read_tasks    │ │ web_search   │
                │ create_event │ │ read_calendar │ │              │
                │ draft_email  │ │ read_emails   │ └──────────────┘
                │ save_note    │ │ search_emails │
                │ add_to_notion│ │ search_notion │
                │ update_task  │ │               │
                │ create_project│ │              │
                │ set_reminder │ │               │
                │ link_to_project│               │
                └──────┬───────┘ └──────┬───────┘
                       │                │
          ┌────────────┼────────────────┼────────────┐
          ▼            ▼                ▼            ▼
    ┌──────────┐ ┌──────────┐  ┌──────────┐ ┌──────────┐
    │ Airtable │ │  Notion  │  │ Outlook  │ │ Google   │
    │ (pro)    │ │ (perso)  │  │ (pro)    │ │ (perso)  │
    │          │ │          │  │          │ │          │
    │ Todo     │ │ 7 bases  │  │ Calendar │ │ Calendar │
    │ Notes    │ │          │  │ Mail     │ │ Mail     │
    └──────────┘ └──────────┘  └──────────┘ └──────────┘
                       │
                  ┌────┴────┐
                  │ SQLite  │
                  │         │
                  │fragments│
                  │projects │
                  │reminders│
                  │summaries│
                  │heartbeat│
                  └─────────┘
```
