# 🔧 CORRECTIONS - Séquences 00 & 01

> **Mission pour Kimi** : Corriger le projet pour qu'il respecte strictement les séquences 00-BOOTSTRAP et 01-SQUELETTE.

---

## ⚠️ PROBLÈMES DÉTECTÉS

### Séquence 00 - BOOTSTRAP
1. ❌ **Pas de TypeScript** : Le projet est en JavaScript, doit être en TypeScript
2. ❌ **tsconfig.json manquant** : Nécessaire pour la compilation TypeScript
3. ❌ **package.json incorrect** : Version 1.0.0 au lieu de 2.0.0, scripts manquants
4. ❌ **Types vides** : src/types/index.ts et src/types/puzzle.ts sont vides (0 bytes)
5. ❌ **Config sans validation** : src/config.js au lieu de src/config/index.ts avec Zod
6. ❌ **Dépendances incorrectes** : better-sqlite3 au lieu de sqlite3, pas de zod/tsx/typescript

### Séquence 01 - SQUELETTE
1. ❌ **Middlewares vides** : logger.ts et errorHandler.ts sont à 0 bytes
2. ❌ **Routes incorrectes** : dispatch.js au lieu de webhook.ts
3. ❌ **Endpoints incorrects** : POST /dispatch au lieu de POST /webhook/telegram
4. ❌ **Pas de validation Zod** : Les routes n'utilisent pas Zod pour valider les payloads

---

## 🎯 OBJECTIF

Transformer le projet JavaScript actuel en projet TypeScript conforme aux séquences 00 et 01, **SANS perdre les fonctionnalités existantes** (LLM, DB, crons, connecteurs).

---

## 📋 PLAN D'ACTION

### PHASE 1 : Migration TypeScript (Séquence 00)

#### Étape 1.1 : Installer les dépendances TypeScript

```bash
npm install --save-dev typescript tsx @types/express @types/node @types/node-cron
npm install zod
```

#### Étape 1.2 : Créer tsconfig.json

**Fichier : `tsconfig.json`**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

#### Étape 1.3 : Mettre à jour package.json

**Modifier les sections suivantes dans `package.json`** :

```json
{
  "version": "2.0.0",
  "type": "module",
  "main": "dist/index.js",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "typecheck": "tsc --noEmit"
  }
}
```

#### Étape 1.4 : Créer src/types/index.ts

**Fichier : `src/types/index.ts`**
```typescript
// Domaine d'action : pro ou perso
export type Domain = 'pro' | 'perso';

// État de traitement d'un message
export type MessageStatus = 'pending' | 'processing' | 'completed' | 'error';

// Tool appelable par le LLM
export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// Résultat d'un tool
export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

// Message entrant (de Telegram via n8n)
export interface IncomingMessage {
  id: string;
  text: string;
  from: string;
  timestamp: number;
  domain?: Domain;
  metadata?: Record<string, unknown>;
}

// Contexte utilisateur stocké
export interface UserContext {
  userId: string;
  recentMessages: Array<{
    id: string;
    text: string;
    timestamp: number;
  }>;
  preferences: Record<string, unknown>;
  updatedAt: number;
}

// Réponse du dispatcher
export interface DispatcherResponse {
  messageId: string;
  actions: Array<{
    tool: string;
    result: ToolResult;
  }>;
  response: string;
  timestamp: number;
}
```

#### Étape 1.5 : Créer src/config/index.ts avec Zod

**Fichier : `src/config/index.ts`**
```typescript
import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';

dotenvConfig();

const envSchema = z.object({
  // LLM
  DISPATCHER_MODEL: z.string().default('claude-3-haiku-20240307'),
  REDACTION_MODEL: z.string().default('claude-3-5-sonnet-20241022'),
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY requise'),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN requis'),
  TELEGRAM_CHAT_ID: z.string().min(1, 'TELEGRAM_CHAT_ID requis'),

  // Airtable
  AIRTABLE_API_KEY: z.string().min(1, 'AIRTABLE_API_KEY requise'),
  AIRTABLE_BASE_ID: z.string().min(1, 'AIRTABLE_BASE_ID requis'),

  // Microsoft Graph
  MS_GRAPH_CLIENT_ID: z.string().optional(),
  MS_GRAPH_CLIENT_SECRET: z.string().optional(),
  MS_GRAPH_TENANT_ID: z.string().optional(),

  // Google
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),

  // App
  PORT: z.string().transform(Number).default('3100'),
  DATA_DIR: z.string().default('/app/data'),
  NODE_ENV: z.enum(['development', 'production']).default('development'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Erreur de configuration:');
  parsed.error.errors.forEach(err => {
    console.error(`  - ${err.path}: ${err.message}`);
  });
  process.exit(1);
}

export const CONFIG = parsed.data;
export type Config = z.infer<typeof envSchema>;
```

#### Étape 1.6 : Mettre à jour Dockerfile

**Fichier : `Dockerfile`**
```dockerfile
FROM node:20-alpine

WORKDIR /app

# Installation des dépendances système pour better-sqlite3
RUN apk add --no-cache python3 make g++

COPY package*.json ./
COPY tsconfig.json ./
RUN npm ci

COPY src/ ./src/
RUN npm run build

# Création du répertoire de données
RUN mkdir -p /app/data

EXPOSE 3100

CMD ["npm", "start"]
```

---

### PHASE 2 : Correction Squelette (Séquence 01)

#### Étape 2.1 : Créer src/middleware/logger.ts

**Fichier : `src/middleware/logger.ts`**
```typescript
import { Request, Response, NextFunction } from 'express';

export function logger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const timestamp = new Date().toISOString();
    console.log(
      `[${timestamp}] ${req.method} ${req.path} ${res.statusCode} - ${duration}ms`
    );
  });

  next();
}
```

#### Étape 2.2 : Créer src/middleware/errorHandler.ts

**Fichier : `src/middleware/errorHandler.ts`**
```typescript
import { Request, Response, NextFunction } from 'express';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
}

export function errorHandler(
  err: ApiError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';

  console.error(`[ERROR] ${code}: ${err.message}`);

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: err.message,
    },
  });
}
```

#### Étape 2.3 : Créer src/routes/webhook.ts

**Fichier : `src/routes/webhook.ts`**
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { callLLM } from '../llm/client.js';
import { executeToolCalls } from '../llm/executor.js';
import { buildContext } from '../llm/context-builder.js';
import { saveFragment } from '../db/fragments.js';
import { Domain } from '../types/index.js';

const router = Router();

// Validation du payload
const messageSchema = z.object({
  id: z.string().uuid().optional(),
  text: z.string().min(1),
  from: z.string().min(1),
  timestamp: z.number().optional(),
  domain: z.enum(['pro', 'perso']).optional(),
  metadata: z.record(z.unknown()).optional(),
});

// POST /webhook/telegram - Réception des messages depuis n8n
router.post('/telegram', async (req, res, next) => {
  try {
    const validated = messageSchema.parse(req.body);

    const message = {
      id: validated.id || crypto.randomUUID(),
      text: validated.text,
      from: validated.from,
      timestamp: validated.timestamp || Date.now(),
      domain: validated.domain,
      metadata: validated.metadata,
    };

    console.log(`📩 Message reçu: "${message.text.substring(0, 100)}"`);

    // Build context
    const context = buildContext(message.from);

    // Call LLM
    const llmResponse = await callLLM(message.text, context);

    // Execute tools
    const result = await executeToolCalls(llmResponse, message.from);

    // Save fragment
    const fragmentId = saveFragment({
      userId: message.from,
      messageText: message.text,
      parsedIntent: JSON.stringify(result.actions.map(a => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: result.actions[0]?.params?.domain || 'ambiguous',
      linkedProject: result.actions.find(a => a.params?.project)?.params?.project || null
    });

    console.log(`✅ Dispatch terminé - Fragment ${fragmentId}`);

    res.json({
      success: true,
      data: {
        messageId: message.id,
        reply: result.reply,
        actions: result.actions,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /webhook/test - Test simple
router.get('/test', (_req, res) => {
  res.json({
    success: true,
    message: 'Webhook opérationnel',
    timestamp: new Date().toISOString(),
  });
});

export default router;
```

#### Étape 2.4 : Modifier src/index.ts

**Fichier : `src/index.ts`**
```typescript
import express from 'express';
import { CONFIG } from './config/index.js';
import { logger } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import webhookRoutes from './routes/webhook.js';
import { initDatabase } from './db/init.js';
import { startReminderChecker } from './cron/reminder-checker.js';
import { startDailySynthesis } from './cron/daily-synthesis.js';

const app = express();

// Middleware
app.use(express.json());
app.use(logger);

// Routes
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

app.use('/webhook', webhookRoutes);

// Ancien endpoint pour rétro-compatibilité (sera déprécié)
app.post('/dispatch', webhookRoutes);

// Error handler (toujours dernier)
app.use(errorHandler);

// Startup
async function start() {
  try {
    // Init database
    initDatabase();

    // Start crons
    startReminderChecker();
    startDailySynthesis();

    // Start server
    app.listen(CONFIG.PORT, () => {
      console.log(`🚀 Dispatcher Mental v2.0.0`);
      console.log(`📡 Port: ${CONFIG.PORT}`);
      console.log(`🧠 Mode: ${CONFIG.NODE_ENV}`);
      console.log(`🔗 Endpoints:`);
      console.log(`   - GET  /health`);
      console.log(`   - GET  /webhook/test`);
      console.log(`   - POST /webhook/telegram`);
      console.log(`   - POST /dispatch (legacy)`);
    });
  } catch (err) {
    console.error('❌ Startup failed:', err);
    process.exit(1);
  }
}

start();
```

---

### PHASE 3 : Migration des fichiers JS vers TS

#### Étape 3.1 : Renommer tous les fichiers

**Commandes à exécuter** :
```bash
# Renommer tous les .js en .ts dans src/
find src/ -name "*.js" -exec bash -c 'mv "$0" "${0%.js}.ts"' {} \;

# Supprimer l'ancien config.js (remplacé par config/index.ts)
rm src/config.js
```

#### Étape 3.2 : Ajouter les types dans chaque fichier

Pour chaque fichier .ts, ajouter les imports de types nécessaires :

```typescript
// Exemple pour src/llm/client.ts
import type { Domain } from '../types/index.js';

// Exemple pour src/db/fragments.ts
interface Fragment {
  userId: string;
  messageText: string;
  parsedIntent: string;
  actionsTaken: string;
  domain: string;
  linkedProject: string | null;
}
```

---

## ✅ CRITÈRES DE VALIDATION

### Validation Séquence 00
```bash
# 1. TypeScript compile sans erreur
npm run typecheck
# Attendu : ✓ Aucune erreur

# 2. Build réussit
npm run build
# Attendu : dist/ créé avec fichiers .js

# 3. Serveur démarre
npm run dev
# Attendu : 🚀 Dispatcher Mental v2.0.0

# 4. Health check
curl http://localhost:3100/health
# Attendu : {"status":"ok","version":"2.0.0","timestamp":"..."}
```

### Validation Séquence 01
```bash
# 1. Webhook test
curl http://localhost:3100/webhook/test
# Attendu : {"success":true,"message":"Webhook opérationnel",...}

# 2. Envoi message avec validation
curl -X POST http://localhost:3100/webhook/telegram \
  -H "Content-Type: application/json" \
  -d '{"text":"Test","from":"user-123"}'
# Attendu : {"success":true,"data":{...}}

# 3. Envoi message invalide (sans text)
curl -X POST http://localhost:3100/webhook/telegram \
  -H "Content-Type: application/json" \
  -d '{"from":"user-123"}'
# Attendu : {"success":false,"error":{...}} avec validation Zod

# 4. Logging visible
# Attendu dans console : [2026-02-12T...] POST /webhook/telegram 200 - 1234ms
```

### Validation Docker
```bash
# 1. Build Docker
docker-compose build

# 2. Démarrer
docker-compose up -d

# 3. Vérifier santé
docker-compose ps
# Attendu : dispatcher-mental healthy

# 4. Logs
docker-compose logs dispatcher-core
# Attendu : Pas d'erreurs TypeScript
```

---

## 📝 NOTES IMPORTANTES

### À CONSERVER (ne pas casser)
- ✅ La logique LLM dans src/llm/
- ✅ Les connecteurs dans src/connectors/
- ✅ La base de données SQLite dans src/db/
- ✅ Les crons dans src/cron/
- ✅ Les tools définis (les 7 outils)

### À MIGRER (JS → TS)
- 🔄 Tous les fichiers .js → .ts
- 🔄 Ajouter les types d'interface
- 🔄 Utiliser les types de src/types/index.ts

### À CRÉER (manquants)
- ➕ tsconfig.json
- ➕ src/types/index.ts (avec contenu)
- ➕ src/config/index.ts (remplace config.js)
- ➕ src/middleware/logger.ts (avec contenu)
- ➕ src/middleware/errorHandler.ts (avec contenu)
- ➕ src/routes/webhook.ts (remplace dispatch.js)

---

## 🎯 CHECKLIST FINALE

Avant de considérer la correction terminée, vérifier :

- [ ] tsconfig.json existe et est valide
- [ ] `npm run typecheck` passe sans erreur
- [ ] `npm run build` crée le dossier dist/
- [ ] package.json version = 2.0.0
- [ ] src/types/index.ts contient tous les types (Domain, Tool, etc.)
- [ ] src/config/index.ts utilise Zod pour validation
- [ ] src/middleware/logger.ts n'est pas vide (63 lignes attendues)
- [ ] src/middleware/errorHandler.ts n'est pas vide (96 lignes attendues)
- [ ] src/routes/webhook.ts existe avec POST /webhook/telegram
- [ ] src/index.ts utilise les middlewares logger et errorHandler
- [ ] Tous les fichiers .js sont convertis en .ts
- [ ] Le serveur démarre sans erreur
- [ ] Les tests curl fonctionnent
- [ ] Docker build réussit
- [ ] Les fonctionnalités existantes (LLM, DB, crons) fonctionnent toujours

---

## ⚡ ORDRE D'EXÉCUTION RECOMMANDÉ

**Jour 1 - Setup TypeScript (2h)**
1. Installer dépendances TypeScript
2. Créer tsconfig.json
3. Créer src/types/index.ts
4. Créer src/config/index.ts avec Zod
5. Mettre à jour package.json
6. Test : `npm run typecheck` (accepter les erreurs pour l'instant)

**Jour 2 - Middlewares et Routes (1h)**
1. Écrire src/middleware/logger.ts
2. Écrire src/middleware/errorHandler.ts
3. Créer src/routes/webhook.ts
4. Modifier src/index.ts pour utiliser webhook routes
5. Test : curl sur /webhook/test et /webhook/telegram

**Jour 3 - Migration complète (3h)**
1. Renommer tous les .js en .ts
2. Ajouter les types dans chaque fichier
3. Corriger les erreurs TypeScript une par une
4. Test : `npm run typecheck` → 0 erreur
5. Test : `npm run build` → dist/ créé
6. Test : docker-compose build → succès

**Jour 4 - Validation finale (1h)**
1. Tester tous les endpoints
2. Vérifier les fonctionnalités existantes
3. Valider avec les critères ci-dessus
4. Mettre à jour le workflow n8n pour utiliser /webhook/telegram

---

## 🚨 EN CAS DE PROBLÈME

Si la migration casse quelque chose :

1. **Garder l'ancien endpoint /dispatch** en legacy (déjà fait dans index.ts ci-dessus)
2. **Ne pas supprimer les fichiers .js** avant que les .ts fonctionnent
3. **Migrer module par module** : commencer par les plus simples (utils, types)
4. **Tester après chaque migration** : ne pas tout migrer d'un coup

---

**Bon courage Kimi ! 💪**

Commence par la Phase 1 (TypeScript setup) et valide chaque étape avant de passer à la suivante.
