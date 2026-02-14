# Dispatcher Mental — Index des séquences de build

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
  00-BOOTSTRAP.md        → Environnement, Docker, structure projet
  01-SQUELETTE.md        → Service Express + endpoint mock
  02-LLM-TOOLS.md        → Intégration LLM + définition des 7 tools
  03-GATEWAY-TELEGRAM.md → Workflow n8n Telegram ↔ Dispatcher
  04-CONTEXT-STORE.md    → SQLite + mémoire contextuelle
  05-RAPPELS.md          → Cron job + envoi Telegram

PHASE 2 — Connecteurs (les bras)
  06-AIRTABLE.md         → Tâches et notes dans Airtable
  07-OUTLOOK-CALENDAR.md → Événements pro dans Outlook
  08-OUTLOOK-MAIL.md     → Brouillons pro dans Outlook
  09-GOOGLE-CALENDAR.md  → Événements perso dans Google Calendar
  10-GOOGLE-MAIL.md      → Brouillons perso dans Gmail

PHASE 3 — Intelligence (le cerveau évolué)
  11-PUZZLE-ASSEMBLER.md → Détection de liens entre messages
  12-ROUTING-MODELE.md   → Haiku par défaut, Sonnet pour mails
  13-SYNTHESE.md         → Résumé quotidien automatique
```

## Routing pro/perso (référence globale)

```
Tool              │ domain="pro"              │ domain="perso"
──────────────────┼───────────────────────────┼──────────────────────────
create_task       │ Airtable (table Todo)     │ Airtable (table Todo Perso)
create_event      │ Outlook Calendar          │ Google Calendar
draft_email       │ Outlook (brouillon)       │ Gmail (brouillon)
save_note         │ Airtable (table Notes)    │ Airtable (table Notes Perso)
link_to_project   │ Airtable                  │ Airtable
set_reminder      │ SQLite + Telegram         │ SQLite + Telegram
ask_clarification │ Telegram                  │ Telegram
```

## Variables d'environnement (toutes séquences)

```env
# LLM
DISPATCHER_MODEL=claude-haiku
ANTHROPIC_API_KEY=sk-ant-...

# Telegram
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=987654321

# Airtable
AIRTABLE_API_KEY=pat...
AIRTABLE_BASE_ID=app...

# Microsoft Graph — PRO
MS_GRAPH_CLIENT_ID=...
MS_GRAPH_CLIENT_SECRET=...
MS_GRAPH_TENANT_ID=...

# Google — PERSO
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...

# App
PORT=3100
DATA_DIR=/app/data
```
