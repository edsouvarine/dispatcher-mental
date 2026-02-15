# Séquence 23 — COWORK GATEWAY

## Prérequis
- Séquences 21 (FILESYSTEM) et 22 (WEB) complètes
- Séquences 06c (AIRTABLE-AMELIORATIONS) complète

## Mission
Créer une **porte d'entrée isolée** pour le mode "cowork" :
1. Endpoint `/webhook/cowork` distinct de `/webhook/telegram`
2. Authentification renforcée (token secret dédié)
3. Routage vers **Claude Opus** (le plus capable) pour les tâches complexes
4. Tools spéciaux disponibles uniquement en mode cowork : filesystem + web
5. Réponses plus longues et structurées (mode rapport)

## Concept cowork

Le mode cowork est activé quand l'utilisateur veut **travailler sur un sujet en profondeur** :
- Analyser des documents
- Faire des recherches web et compiler un rapport
- Gérer des fichiers de projet
- Tâches multi-étapes avec résultats écrits dans workspace

Contrairement au mode telegram (messages courts, actions rapides), cowork attend des réponses détaillées.

## Variables d'environnement

```env
COWORK_SECRET=mon_secret_tres_long_et_unique  # Token d'authentification cowork
COWORK_MODEL=claude-opus-4-6                   # Modèle Opus pour cowork
# Si absent, fallback sur ANTHROPIC_MODEL (Sonnet)
```

## Fichiers à créer/modifier

```
src/routes/cowork.ts           # Nouveau : endpoint /webhook/cowork
src/llm/cowork-executor.ts     # Nouveau : boucle agentic cowork (Opus + tools étendus)
src/llm/cowork-prompt.ts       # Nouveau : system prompt mode cowork
src/llm/tools.ts               # Ajout exports coworkTools (superset des tools telegram)
src/index.ts                   # Enregistrement route /webhook/cowork
```

## Specs — src/routes/cowork.ts

```typescript
import { Router, Request, Response } from 'express';
import { runCoworkLoop } from '../llm/cowork-executor.js';
import { logger } from '../utils/logger.js';

export const coworkRouter = Router();

const COWORK_SECRET = process.env.COWORK_SECRET;

coworkRouter.post('/', async (req: Request, res: Response) => {
  // Auth : Bearer token ou header X-Cowork-Token
  const authHeader = req.headers['authorization'] || req.headers['x-cowork-token'];
  const token = typeof authHeader === 'string'
    ? authHeader.replace(/^Bearer\s+/, '')
    : null;

  if (!COWORK_SECRET || token !== COWORK_SECRET) {
    logger.warn({ event: 'cowork_auth_failed', ip: req.ip });
    return res.status(401).json({ error: 'Non autorisé' });
  }

  const { text, from = 'user', session_id, files } = req.body;

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Champ text requis' });
  }

  try {
    logger.info({ event: 'cowork_request', from, length: text.length });

    const result = await runCoworkLoop({
      message: text,
      userId: from,
      sessionId: session_id,
      attachedFiles: files || []
    });

    res.json({
      success: true,
      data: {
        reply: result.reply,
        actions: result.actions,
        turns: result.turns,
        model: result.model,
        files_written: result.filesWritten || []
      }
    });
  } catch (err: any) {
    logger.error({ event: 'cowork_error', error: err.message });
    res.status(500).json({ success: false, error: err.message });
  }
});
```

## Specs — src/llm/cowork-executor.ts

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { getCoworkSystemPrompt } from './cowork-prompt.js';
import { allCoworkTools } from './tools.js';
import { executeCoworkTool } from './cowork-tool-executor.js';
import { CONFIG } from '../config.js';

const MAX_TURNS = 10; // Plus de tours qu'en mode telegram (5)

export async function runCoworkLoop(params: {
  message: string;
  userId: string;
  sessionId?: string;
  attachedFiles?: string[];
}): Promise<{
  reply: string;
  actions: Array<{ tool: string; input: any; result: any }>;
  turns: number;
  model: string;
  filesWritten: string[];
}> {
  const client = new Anthropic({ apiKey: CONFIG.anthropicApiKey });
  const model = process.env.COWORK_MODEL || CONFIG.anthropicModel;
  const systemPrompt = getCoworkSystemPrompt();

  const messages: any[] = [
    { role: 'user', content: params.message }
  ];

  const actions: any[] = [];
  const filesWritten: string[] = [];
  let turns = 0;

  while (turns < MAX_TURNS) {
    turns++;

    const response = await client.messages.create({
      model,
      max_tokens: 4096, // Plus long qu'en mode telegram (1024)
      system: systemPrompt,
      tools: allCoworkTools,
      messages
    });

    // Accumuler la réponse dans messages
    messages.push({ role: 'assistant', content: response.content });

    if (response.stop_reason === 'end_turn') {
      const textBlock = response.content.find((b: any) => b.type === 'text');
      const reply = textBlock?.text || '';
      return { reply, actions, turns, model, filesWritten };
    }

    if (response.stop_reason === 'tool_use') {
      const toolResults: any[] = [];

      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;

        let result: any;
        try {
          result = await executeCoworkTool(block.name, block.input);

          // Tracker les fichiers écrits
          if (block.name === 'write_file' && result.path) {
            filesWritten.push(result.path);
          }
        } catch (err: any) {
          result = { error: err.message };
        }

        actions.push({ tool: block.name, input: block.input, result });
        toolResults.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: JSON.stringify(result)
        });
      }

      messages.push({ role: 'user', content: toolResults });
    }
  }

  // Max turns atteint
  const lastText = messages
    .filter(m => m.role === 'assistant')
    .flatMap(m => Array.isArray(m.content) ? m.content : [m.content])
    .filter(b => b?.type === 'text')
    .pop()?.text || 'Tâche incomplète (max tours atteint)';

  return { reply: lastText, actions, turns, model, filesWritten };
}
```

## Tools disponibles en mode cowork

En mode cowork, **tous les tools telegram** + les tools spéciaux :

```typescript
// Dans src/llm/tools.ts — export supplémentaire
export const allCoworkTools = [
  ...telegramTools,     // Tous les tools existants (create_task, add_to_notion, etc.)
  ...filesystemTools,   // list_files, read_file, write_file (séquence 21)
  ...webTools           // search_web, fetch_url (séquence 22)
];
```

## System prompt cowork — src/llm/cowork-prompt.ts

```typescript
export function getCoworkSystemPrompt(): string {
  return `Tu es un assistant de travail avancé (mode COWORK) pour Nico.

CONTEXTE MODE COWORK :
- Ce mode est réservé aux tâches complexes : analyse, recherche, rédaction de rapports
- Tu as accès au filesystem (workspace/exports) et au web (Brave Search + fetch)
- Tes réponses peuvent être longues et structurées (markdown, titres, listes)
- Tu peux enchaîner plusieurs outils sur plusieurs tours

DIFFÉRENCES AVEC LE MODE TELEGRAM :
- Max 10 tours d'outils (vs 5 en telegram)
- Réponses plus détaillées bienvenues
- Tu peux écrire des fichiers dans /app/data/exports/ pour livrer des rapports

WORKFLOW TYPE :
1. Analyser la demande
2. Chercher/lire les informations nécessaires (web ou filesystem)
3. Traiter et synthétiser
4. Enregistrer les résultats (Airtable/Notion ET/OU exports si rapport)
5. Résumé clair à l'utilisateur

${baseSystemPrompt()}
`; // Inclure le prompt de base pour les règles communes (domaines, projets, etc.)
}
```

## Enregistrement dans src/index.ts

```typescript
import { coworkRouter } from './routes/cowork.js';

// Après les routes existantes
app.use('/webhook/cowork', coworkRouter);
```

## Sécurité

| Risque | Mitigation |
|--------|-----------|
| Accès non autorisé | Token secret long + validation stricte |
| Path traversal filesystem | Whitelist dans filesystem.ts (séq. 21) |
| SSRF via fetch_url | Validation URL + timeout 10s |
| Boucle infinie | MAX_TURNS = 10 strict |
| Coût Opus trop élevé | Réservé au mode cowork uniquement (pas telegram) |

## Test de validation

```bash
# Export le token pour les tests
export COWORK_TOKEN="mon_secret_tres_long_et_unique"

# Test 1 : Authentification
curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COWORK_TOKEN" \
  -d '{"text": "Bonjour, es-tu en mode cowork ?", "from": "nico"}'
# → success:true, model contient "opus"

# Test 2 : Auth refusée
curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Content-Type: application/json" \
  -d '{"text": "test", "from": "nico"}'
# → 401 Non autorisé

# Test 3 : Tâche cowork complète
curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COWORK_TOKEN" \
  -d '{
    "text": "Cherche les normes HACCP pour restauration collective et écris un résumé dans exports/haccp-resume.txt",
    "from": "nico"
  }'
# → search_web + fetch_url + write_file
# → files_written contient le chemin
# → cat ~/projets/workflow2.0/data/exports/haccp-resume.txt
```

## Ce que la séquence suivante attend
- `/webhook/cowork` opérationnel avec auth Bearer
- Routage vers Opus si `COWORK_MODEL` configuré
- Tools filesystem + web disponibles uniquement en mode cowork
- `MAX_TURNS = 10` en mode cowork
