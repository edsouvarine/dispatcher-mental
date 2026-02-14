# Séquence 00 — BOOTSTRAP

## Prérequis
- VPS Hetzner avec Ubuntu + Docker + Docker Compose installés
- n8n déjà déployé et accessible
- Accès SSH au VPS

## Mission
Créer la structure du projet et l'environnement Docker de base.

## Ce que tu dois produire

### Structure de fichiers

```
dispatcher-mental/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── data/                    # Volume SQLite (gitignored)
└── src/
    └── config.js            # Chargement des variables d'environnement
```

### Dockerfile

```dockerfile
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY src/ ./src/
EXPOSE 3100
CMD ["node", "src/index.js"]
```

### docker-compose.yml

```yaml
version: '3.8'
services:
  dispatcher-core:
    build: .
    ports:
      - "3100:3100"
    volumes:
      - ./data:/app/data
    env_file:
      - .env
    restart: unless-stopped
```

### package.json

```json
{
  "name": "dispatcher-mental",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/index.js",
    "dev": "node --watch src/index.js"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.24.0",
    "@azure/msal-node": "^2.6.0",
    "@notionhq/client": "^2.2.0",
    "airtable": "^0.12.0",
    "better-sqlite3": "^9.0.0",
    "dayjs": "^1.11.0",
    "dotenv": "^16.3.0",
    "express": "^4.18.0",
    "googleapis": "^130.0.0"
  }
}
```

### src/config.js

```javascript
import dotenv from 'dotenv';
dotenv.config();

export const config = {
  // App
  port: process.env.PORT || 3100,
  dataDir: process.env.DATA_DIR || './data',

  // LLM
  dispatcherModel: process.env.DISPATCHER_MODEL || 'claude-haiku-4-5-20251001',
  redactionModel: process.env.REDACTION_MODEL || 'claude-sonnet-4-5-20250514',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY,

  // Telegram
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN,
  telegramChatId: process.env.TELEGRAM_CHAT_ID,

  // Airtable
  airtableApiKey: process.env.AIRTABLE_API_KEY,
  airtableBaseId: process.env.AIRTABLE_BASE_ID,

  // Notion
  notionApiKey: process.env.NOTION_API_KEY,
  notionDatabases: {
    inbox: process.env.NOTION_DB_INBOX,
    journal: process.env.NOTION_DB_JOURNAL,
    idees: process.env.NOTION_DB_IDEES,
    lectures: process.env.NOTION_DB_LECTURES,
    objectifs: process.env.NOTION_DB_OBJECTIFS,
    courses: process.env.NOTION_DB_COURSES,
    sante: process.env.NOTION_DB_SANTE,
  },

  // Microsoft Graph (Pro)
  msGraphClientId: process.env.MS_GRAPH_CLIENT_ID,
  msGraphClientSecret: process.env.MS_GRAPH_CLIENT_SECRET,
  msGraphTenantId: process.env.MS_GRAPH_TENANT_ID,

  // Google (Perso)
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  googleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN,

  // Heartbeats
  heartbeatActiveStart: parseInt(process.env.HEARTBEAT_ACTIVE_START || '8'),
  heartbeatActiveEnd: parseInt(process.env.HEARTBEAT_ACTIVE_END || '20'),
  heartbeatInactiveProjectDays: parseInt(process.env.HEARTBEAT_INACTIVE_PROJECT_DAYS || '5'),
};
```

### .env.example

```env
# App
PORT=3100
DATA_DIR=/app/data

# LLM
DISPATCHER_MODEL=claude-haiku-4-5-20251001
REDACTION_MODEL=claude-sonnet-4-5-20250514
ANTHROPIC_API_KEY=

# Telegram
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=

# Airtable
AIRTABLE_API_KEY=
AIRTABLE_BASE_ID=

# Notion
NOTION_API_KEY=
NOTION_DB_INBOX=
NOTION_DB_JOURNAL=
NOTION_DB_IDEES=
NOTION_DB_LECTURES=
NOTION_DB_OBJECTIFS=
NOTION_DB_COURSES=
NOTION_DB_SANTE=

# Microsoft Graph (Pro)
MS_GRAPH_CLIENT_ID=
MS_GRAPH_CLIENT_SECRET=
MS_GRAPH_TENANT_ID=

# Google (Perso)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=

# Heartbeats (optionnel)
HEARTBEAT_ACTIVE_START=8
HEARTBEAT_ACTIVE_END=20
HEARTBEAT_INACTIVE_PROJECT_DAYS=5
```

### .gitignore

```
node_modules/
data/
.env
```

## Test de validation

```bash
cd dispatcher-mental
cp .env.example .env
docker compose build
docker compose up -d
docker compose logs dispatcher-core
# → Doit montrer que le container démarre sans erreur
```

## Ce que la séquence suivante attend
- Le dossier `dispatcher-mental/` existe avec la structure ci-dessus
- `docker compose build` réussit
- `src/config.js` exporte un objet `config` avec toutes les clés (LLM, Telegram, Airtable, Notion, MS Graph, Google, Heartbeats)
