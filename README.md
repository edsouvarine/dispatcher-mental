# 🧠 Dispatcher Mental - Workflow 2.0

Assistant personnel intelligent avec routing automatique pro/perso.

## 🚀 Démarrage rapide

```bash
# 1. Cloner et entrer dans le dossier
cd workflow2.0

# 2. Copier la configuration
cp .env.example .env
# → Éditer .env avec vos clés API

# 3. Lancer avec Docker
docker-compose up -d

# 4. Vérifier le health check
curl http://localhost:3100/health
```

## 📁 Structure du projet

```
workflow2.0/
├── docker-compose.yml       # Docker + n8n
├── Dockerfile               # Image Dispatcher
├── .env.example             # Variables d'environnement
├── package.json             # Dépendances Node.js
├── tsconfig.json            # Config TypeScript
├── src/
│   ├── index.ts             # Point d'entrée
│   ├── config/
│   │   ├── index.ts         # Config env vars
│   │   ├── tools.ts         # Définitions 7 tools
│   │   └── models.ts        # Config modèles LLM
│   ├── routes/
│   │   └── webhook.ts       # Endpoints webhook
│   ├── middleware/
│   │   ├── logger.ts        # Logging HTTP
│   │   └── errorHandler.ts  # Gestion erreurs
│   ├── services/
│   │   ├── dispatcher.ts    # Logique principale
│   │   ├── llm.ts           # Client Anthropic
│   │   ├── llm/
│   │   │   ├── haiku.ts     # Client Haiku
│   │   │   ├── sonnet.ts    # Client Sonnet
│   │   │   └── complexity.ts # Détection complexité
│   │   ├── telegram.ts      # Envoi Telegram
│   │   ├── store/
│   │   │   ├── index.ts     # Client SQLite
│   │   │   ├── schema.ts    # Tables DB
│   │   │   ├── messages.ts  # CRUD messages
│   │   │   └── context.ts   # Contexte utilisateur
│   │   ├── tools/
│   │   │   ├── base.ts      # Interface Tool
│   │   │   ├── createTask.ts
│   │   │   ├── createEvent.ts
│   │   │   ├── draftEmail.ts
│   │   │   ├── saveNote.ts
│   │   │   ├── linkToProject.ts
│   │   │   ├── setReminder.ts
│   │   │   ├── askClarification.ts
│   │   │   └── index.ts     # Tool registry
│   │   ├── airtable/        # Connecteur Airtable
│   │   ├── microsoft/       # Connecteur Outlook
│   │   ├── google/          # Connecteur Google
│   │   ├── reminders/       # Système rappels
│   │   ├── puzzle/          # Puzzle assembler
│   │   └── synthesis/       # Synthèse quotidienne
│   └── types/
│       ├── index.ts         # Types principaux
│       └── puzzle.ts        # Types puzzle
├── n8n-workflows/           # Workflows n8n (JSON)
└── sequences/               # Documentation des séquences
    ├── INDEX.md             # Index des séquences
    ├── 00-BOOTSTRAP.md
    ├── 01-SQUELETTE.md
    ├── 02-LLM-TOOLS.md
    ├── 03-GATEWAY-TELEGRAM.md
    ├── 04-CONTEXT-STORE.md
    ├── 05-RAPPELS.md
    ├── 06-AIRTABLE.md
    ├── 07-OUTLOOK-CALENDAR.md
    ├── 08-OUTLOOK-MAIL.md
    ├── 09-GOOGLE-CALENDAR.md
    ├── 10-GOOGLE-MAIL.md
    ├── 11-PUZZLE-ASSEMBLER.md
    ├── 12-ROUTING-MODELE.md
    └── 13-SYNTHESE.md
```

## 🔧 Configuration requise

### Variables d'environnement (.env)

```env
# LLM
ANTHROPIC_API_KEY=sk-ant-...

# Telegram
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHAT_ID=987654321

# Airtable
AIRTABLE_API_KEY=pat...
AIRTABLE_BASE_ID=app...

# Microsoft Graph (Outlook)
MS_GRAPH_CLIENT_ID=...
MS_GRAPH_CLIENT_SECRET=...
MS_GRAPH_TENANT_ID=...

# Google (Gmail/Calendar)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...

# App
PORT=3100
DATA_DIR=/app/data
```

## 📲 Commandes Telegram

| Commande | Description |
|----------|-------------|
| `/start` | Démarrer le bot |
| `/help` | Afficher l'aide |
| `/pro [msg]` | Forcer mode professionnel |
| `/perso [msg]` | Forcer mode personnel |
| `/status` | Voir son contexte |
| `/rappels` | Liste des rappels programmés |
| `/synthese` | Résumé de l'activité |

## 🧩 Les 7 Tools

| Tool | Domain=pro | Domain=perso |
|------|------------|--------------|
| `create_task` | Airtable Todo | Airtable Todo Perso |
| `create_event` | Outlook Calendar | Google Calendar |
| `draft_email` | Outlook | Gmail |
| `save_note` | Airtable Notes | Airtable Notes Perso |
| `link_to_project` | Airtable Projects | Airtable Projects |
| `set_reminder` | SQLite + Telegram | SQLite + Telegram |
| `ask_clarification` | Telegram | Telegram |

## 🧠 Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Telegram   │────▶│     n8n     │────▶│  Dispatcher │
│  (User)     │     │   (Gateway) │     │   Mental    │
└─────────────┘     └─────────────┘     └──────┬──────┘
                                               │
                    ┌──────────────────────────┼──────────┐
                    │                          │          │
                    ▼                          ▼          ▼
              ┌─────────┐               ┌──────────┐ ┌────────┐
              │  LLM    │               │  SQLite  │ │Airtable│
              │Haiku/   │               │  Store   │ │        │
              │Sonnet   │               └──────────┘ └────────┘
              └────┬────┘                    │
                   │         ┌───────────────┼───────────────┐
                   │         │               │               │
                   ▼         ▼               ▼               ▼
              ┌────────┐ ┌────────┐    ┌─────────┐     ┌──────────┐
              │Outlook │ │ Google │    │Telegram │     │  Cron    │
              │(Pro)   │ │(Perso) │    │Notifs   │     │Rappels   │
              └────────┘ └────────┘    └─────────┘     └──────────┘
```

## 📝 Exemples d'utilisation

### Créer une tâche
```
Préparer la présentation client pour vendredi
```
→ 💼 Tâche créée dans Airtable (Todo)

### Programmer un rendez-vous
```
Réunion avec Marie demain à 14h au bureau
```
→ 💼 📅 Événement créé dans Outlook Calendar

### Rédiger un email
```
Écris un email à contact@entreprise.com pour confirmer notre RDV
```
→ 💼 ✉️ Brouillon créé dans Outlook

### Mode perso
```
/perso Rappelle-moi d'appeler maman ce soir à 19h
```
→ 🏠 ⏰ Rappel créé (notification Telegram à 19h)

### Sauvegarder une note
```
Note: idée cadeau anniversaire - un livre de cuisine italienne
```
→ 🏠 📌 Note sauvegardée dans Airtable (Notes Perso)

## 🛠️ Développement

```bash
# Mode développement
npm install
npm run dev

# Vérification types
npm run typecheck

# Build production
npm run build

# Tests
npm test
```

## 📊 Monitoring

```bash
# Logs
docker-compose logs -f dispatcher

# Base de données
docker-compose exec dispatcher sqlite3 /app/data/dispatcher.db

# Health check
curl http://localhost:3100/health
```

## 🗺️ Roadmap

- [x] Phase 1: Cœur du système
- [x] Phase 2: Connecteurs externes
- [x] Phase 3: Intelligence avancée
- [ ] Amélioration NLP pour le parsing des dates
- [ ] Support des pièces jointes
- [ ] Webhook pour notifications externes
- [ ] Tableau de bord web

## 📄 Licence

MIT

---

Construit avec ❤️ et beaucoup de ☕
