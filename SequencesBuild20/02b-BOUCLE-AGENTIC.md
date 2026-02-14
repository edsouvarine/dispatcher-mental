# Séquence 02b — BOUCLE AGENTIC

## Prérequis
- Séquence 02 terminée (LLM + 7 tools fonctionnels en mode mock)
- `POST /dispatch` appelle le LLM et retourne `{ reply, actions }`
- `src/llm/executor.js` existe avec `executeToolCalls(response)`

## Mission
Transformer le flux "un seul tour" en boucle agentic multi-tours. Aujourd'hui le LLM choisit ses tools à l'aveugle — il ne voit jamais les résultats. Avec la boucle, le LLM appelle un tool, reçoit le résultat, puis décide s'il doit en appeler un autre ou répondre. C'est ce qui transforme le bot d'un routeur de commandes en un vrai assistant capable d'enchaîner des actions.

## Avant / Après

**Avant (un seul tour) :**
```
Message → LLM → [create_task, set_reminder] → executor → réponse
                  (choisis à l'aveugle)         (résultats ignorés par le LLM)
```

**Après (boucle agentic) :**
```
Message → LLM → create_task → résultat "tâche #42 créée"
                    ↓
               LLM voit le résultat → set_reminder (avec ref tâche #42)
                    ↓
               résultat "rappel programmé" → LLM voit le résultat
                    ↓
               LLM rédige la réponse finale → "✅ Tâche créée + rappel programmé"
```

## Fichiers à modifier

```
src/routes/dispatch.js     # Remplacer le flux un-tour par la boucle
src/llm/executor.js        # Exposer executeSingleTool() 
src/llm/client.js          # Accepter un tableau messages (pas juste un string)
```

## Specs détaillées

### Modification de src/llm/client.js

Le client doit accepter soit un string (usage simple), soit un tableau de messages (boucle agentic) :

```javascript
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { tools } from './tools.js';
import { systemPrompt } from './system-prompt.js';

const client = new Anthropic({ apiKey: config.anthropicApiKey });

export async function callLLM(input, options = {}) {
  const model = options.model || config.dispatcherModel;

  // Accepter un string OU un tableau de messages
  let messages;
  if (typeof input === 'string') {
    messages = [{ role: 'user', content: input }];
  } else if (Array.isArray(input)) {
    messages = input;
  } else {
    throw new Error('callLLM: input must be a string or array of messages');
  }

  const response = await client.messages.create({
    model: model,
    max_tokens: options.maxTokens || 1024,
    system: options.systemPrompt || systemPrompt,
    tools: options.tools !== undefined ? options.tools : tools,
    messages: messages
  });

  return response;
}
```

### Modification de src/llm/executor.js

Garder `executeToolCalls()` pour compatibilité, mais ajouter `executeSingleTool()` qui exécute un tool et retourne le résultat :

```javascript
/**
 * Exécute un seul tool call et retourne le résultat
 * @param {string} toolName - Nom du tool
 * @param {object} params - Paramètres du tool
 * @param {string} userId - ID utilisateur (pour les tools qui en ont besoin)
 * @returns {object} Résultat de l'exécution
 */
export async function executeSingleTool(toolName, params, userId) {
  try {
    switch (toolName) {
      case 'create_task':
        // Airtable connecté ou mock selon la séquence
        console.log(`[TOOL] create_task:`, JSON.stringify(params));
        return { success: true, title: params.title, domain: params.domain };

      case 'create_event':
        console.log(`[TOOL] create_event:`, JSON.stringify(params));
        return { success: true, title: params.title, date: params.date, domain: params.domain };

      case 'draft_email':
        console.log(`[TOOL] draft_email:`, JSON.stringify(params));
        return { success: true, to: params.to, subject: params.subject, domain: params.domain };

      case 'save_note':
        console.log(`[TOOL] save_note:`, JSON.stringify(params));
        return { success: true, content: params.content?.substring(0, 50) + '...' };

      case 'link_to_project':
        console.log(`[TOOL] link_to_project:`, JSON.stringify(params));
        return { success: true, item: params.item_description, project: params.project_name };

      case 'ask_clarification':
        console.log(`[TOOL] ask_clarification:`, JSON.stringify(params));
        return { success: true, question: params.question };

      case 'set_reminder':
        console.log(`[TOOL] set_reminder:`, JSON.stringify(params));
        return { success: true, message: params.message, when: params.when };

      default:
        console.warn(`[TOOL] Unknown tool: ${toolName}`);
        return { success: false, error: `Tool inconnu: ${toolName}` };
    }
  } catch (err) {
    console.error(`[TOOL] Error executing ${toolName}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Compatibilité : exécute tous les tool calls d'une réponse (un seul tour)
 * Gardée pour les cas simples ou les tests
 */
export async function executeToolCalls(response) {
  const actions = [];
  const textParts = [];

  for (const block of response.content) {
    if (block.type === 'text') {
      textParts.push(block.text);
    }
    if (block.type === 'tool_use') {
      const result = await executeSingleTool(block.name, block.input);
      actions.push({
        tool: block.name,
        params: block.input,
        result
      });
    }
  }

  return {
    reply: textParts.join('\n') || '✅ Actions traitées',
    actions
  };
}
```

**Note :** Les `case` sont en mode mock ici. Quand les séquences suivantes connectent les vrais services (Airtable, Outlook, etc.), il suffit de remplacer le contenu de chaque `case` — la boucle n'a pas besoin de changer.

### Modification de src/routes/dispatch.js

C'est le changement principal. Remplacer le flux un-tour par la boucle agentic :

```javascript
import { callLLM } from '../llm/client.js';
import { executeSingleTool } from '../llm/executor.js';

const MAX_TURNS = 5; // Sécurité anti-boucle infinie

export async function handleDispatch(req, res) {
  try {
    const { message, userId, timestamp } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Le champ "message" est requis' });
    }

    console.log(`[DISPATCH] Message reçu de ${userId}: "${message}"`);

    // Construire le message initial avec contexte
    // (Le contexte sera enrichi en séquence 04 avec buildContext())
    const contextMessage = `Date: ${timestamp || new Date().toISOString()}\n\n${message}`;

    // --- BOUCLE AGENTIC ---
    const messages = [{ role: 'user', content: contextMessage }];
    let response = await callLLM(messages);
    let allActions = [];
    let turns = 0;

    while (response.stop_reason === 'tool_use' && turns < MAX_TURNS) {
      turns++;
      console.log(`[DISPATCH] Tour agentic #${turns}`);

      const toolResults = [];

      // Exécuter chaque tool call de ce tour
      for (const block of response.content) {
        if (block.type === 'tool_use') {
          console.log(`[DISPATCH] → Tool: ${block.name}`, JSON.stringify(block.input).substring(0, 200));

          const result = await executeSingleTool(block.name, block.input, userId);

          allActions.push({
            tool: block.name,
            params: block.input,
            result
          });

          // Formater le résultat pour le renvoyer au LLM
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: JSON.stringify(result)
          });
        }
      }

      // Renvoyer les résultats au LLM pour qu'il continue ou conclue
      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: toolResults });

      response = await callLLM(messages);
    }

    if (turns >= MAX_TURNS) {
      console.warn(`[DISPATCH] Boucle agentic stoppée après ${MAX_TURNS} tours`);
    }

    // --- EXTRAIRE LA RÉPONSE FINALE ---
    const reply = response.content
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n') || '✅ Actions traitées';

    console.log(`[DISPATCH] Terminé en ${turns} tour(s), ${allActions.length} action(s)`);

    return res.json({ reply, actions: allActions });

  } catch (err) {
    console.error('[DISPATCH] Erreur:', err.message);
    return res.status(500).json({ error: 'Erreur interne', details: err.message });
  }
}
```

## Impact sur les séquences suivantes

Aucune séquence suivante n'a besoin de changer. Quand la séquence 04 (Context Store) modifie `dispatch.js` pour injecter le contexte, c'est juste le `contextMessage` qui change. Quand la séquence 06 (Airtable) remplace les mocks dans `executor.js`, ce sont juste les `case` qui changent. La boucle reste intacte.

La seule chose qui change pour les séquences suivantes : les résultats des tools sont maintenant **visibles par le LLM**. Ça veut dire que quand Airtable retourne `{ id: "rec123", title: "Acheter gants" }`, le LLM peut mentionner cet ID dans sa réponse ou l'utiliser pour un tool suivant. Les connecteurs doivent donc retourner des résultats **informatifs** (pas juste `{ success: true }`).

## Impact sur le coût

La boucle agentic consomme plus de tokens car :
- Chaque tour renvoie tout l'historique (messages + résultats)
- Un message simple = 1 appel LLM, un message complexe = 2-3 appels

Estimation pour Haiku :
- Message simple (1 tool, 1 tour) : ~700 tokens → inchangé
- Message moyen (2 tools, 2 tours) : ~2000 tokens → ~$0.0005
- Message complexe (3+ tools, 3 tours) : ~3500 tokens → ~$0.0009
- **Surcoût mensuel estimé : ~$0.30** (négligeable avec Haiku)

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Message simple (1 tool, 1 tour)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Acheter du sel","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → Logs : "Tour agentic #1" puis réponse
# → actions contient 1 tool (create_task)

# Test 2 : Message multi-actions (le LLM devrait enchaîner)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Appeler Pomona vendredi 10h et me le rappeler jeudi soir","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → Logs : "Tour agentic #1" (create_event) puis "Tour agentic #2" (set_reminder)
# → actions contient 2 tools
# → Le LLM voit le résultat du create_event avant de créer le reminder

# Test 3 : Message ambigu (ask_clarification, pas de boucle longue)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Faut penser au truc","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → 1 tour max, ask_clarification
# → La boucle s'arrête car le LLM répond avec du texte après

# Test 4 : Vérifier la sécurité anti-boucle
# (Normalement ne se déclenche jamais, mais vérifier dans les logs)
# → Si "Boucle agentic stoppée après 5 tours" apparaît, c'est que le LLM boucle
# → Ajuster le system prompt si ça arrive

# Vérifier les logs complets :
docker compose logs -f dispatcher-core
# → Doit montrer les tours, les tools appelés, et les résultats renvoyés au LLM
```

## Vérification avancée : le LLM utilise-t-il vraiment les résultats ?

```bash
# Ce test vérifie que le LLM VOIT les résultats des tools
# et adapte sa réponse en conséquence

curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Crée une tâche pour commander chez Pomona et note le numéro de la tâche dans un rappel pour demain","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → Tour 1 : create_task → résultat avec titre
# → Tour 2 : set_reminder → le message du rappel DEVRAIT référencer la tâche
# → La réponse finale devrait mentionner les deux actions de manière cohérente
```

## Ce que la séquence suivante attend
- `POST /dispatch` utilise la boucle agentic (max 5 tours)
- Le LLM reçoit les résultats de chaque tool et peut enchaîner
- `executeSingleTool()` est exportée et prête à être enrichie par les connecteurs
- `callLLM()` accepte un string OU un tableau de messages
- La sécurité anti-boucle infinie est en place (MAX_TURNS = 5)
- Toutes les séquences suivantes (03 à 15) fonctionnent sans modification
