# Séquence 02 — LLM + TOOLS

## Prérequis
- Séquence 01 terminée
- `POST /dispatch` fonctionne et retourne un JSON echo
- Clé API LLM disponible (ANTHROPIC_API_KEY)

## Mission
Remplacer le mock echo par un vrai appel LLM avec 10 tools définis. Le LLM analyse le message et retourne les tools à exécuter. Les tools ne font rien de réel encore — ils loguent et retournent un succès simulé. L'important est que le LLM choisisse les bons tools.

## Dépendance npm à ajouter

```bash
npm install @anthropic-ai/sdk
```

## Fichiers à créer

```
src/
└── llm/
    ├── client.js           # Client API LLM
    ├── tools.js            # Définition des 10 tools
    ├── system-prompt.js    # Prompt système du Dispatcher
    └── executor.js         # Exécute les tool calls (mock pour l'instant)
```

## Fichier à modifier

```
src/
└── routes/
    └── dispatch.js         # Remplacer l'echo par l'appel LLM
```

## Specs détaillées

### src/llm/tools.js

Exporter un tableau de 10 tools au format Anthropic :

```javascript
export const tools = [
  {
    name: "create_task",
    description: "Créer une tâche/todo. Pro → Airtable, Perso → Notion ou Airtable.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Titre de la tâche" },
        project: { type: "string", description: "Projet lié si identifié" },
        priority: { type: "string", enum: ["haute", "moyenne", "basse"], description: "Priorité" },
        due_date: { type: "string", description: "Date d'échéance au format YYYY-MM-DD" },
        domain: { type: "string", enum: ["pro", "perso"], description: "Domaine pro ou perso" }
      },
      required: ["title", "domain"]
    }
  },
  {
    name: "create_event",
    description: "Créer un événement dans le calendrier. Pro → Outlook, Perso → Google Calendar.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Titre de l'événement" },
        date: { type: "string", description: "Date au format YYYY-MM-DD" },
        time: { type: "string", description: "Heure au format HH:MM (défaut 10:00)" },
        duration_minutes: { type: "integer", description: "Durée en minutes (défaut 30)" },
        type: { type: "string", enum: ["rdv", "appel", "rappel", "deadline"] },
        domain: { type: "string", enum: ["pro", "perso"], description: "pro → Outlook, perso → Google Calendar" }
      },
      required: ["title", "date", "domain"]
    }
  },
  {
    name: "draft_email",
    description: "Créer un brouillon de mail. Pro → Outlook, Perso → Gmail. Jamais envoyé automatiquement.",
    input_schema: {
      type: "object",
      properties: {
        to: { type: "string", description: "Destinataire" },
        subject: { type: "string", description: "Objet du mail" },
        body_instructions: { type: "string", description: "Instructions pour le contenu du mail" },
        urgency: { type: "string", enum: ["urgent", "normal", "quand_possible"] },
        domain: { type: "string", enum: ["pro", "perso"], description: "pro → Outlook, perso → Gmail" }
      },
      required: ["to", "subject", "domain"]
    }
  },
  {
    name: "save_note",
    description: "Sauvegarder une note ou idée courte. Pro → Airtable, Perso → Notion Inbox.",
    input_schema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Contenu de la note" },
        category: { type: "string", enum: ["idee", "reflexion", "reference", "projet"] },
        domain: { type: "string", enum: ["pro", "perso"] },
        linked_project: { type: "string", description: "Projet lié si pertinent" }
      },
      required: ["content", "domain"]
    }
  },
  {
    name: "link_to_project",
    description: "Associer un élément à un projet existant",
    input_schema: {
      type: "object",
      properties: {
        item_description: { type: "string" },
        project_name: { type: "string" },
        relationship: { type: "string", description: "Nature du lien" }
      },
      required: ["item_description", "project_name"]
    }
  },
  {
    name: "ask_clarification",
    description: "Demander une clarification quand le message est trop ambigu pour agir",
    input_schema: {
      type: "object",
      properties: {
        question: { type: "string", description: "Question à poser" },
        options: { type: "array", items: { type: "string" }, description: "Options suggérées" }
      },
      required: ["question"]
    }
  },
  {
    name: "set_reminder",
    description: "Programmer un rappel futur envoyé sur Telegram",
    input_schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "Message du rappel" },
        when: { type: "string", description: "Quand envoyer (format YYYY-MM-DDTHH:MM ou expression relative)" },
        context: { type: "string", description: "Contexte du rappel" }
      },
      required: ["message", "when"]
    }
  },
  {
    name: "create_project",
    description: "Créer un nouveau projet quand un sujet récurrent émerge (3+ messages sur le même thème)",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nom du projet" },
        domain: { type: "string", enum: ["pro", "perso"] },
        description: { type: "string", description: "Description courte du projet" },
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "Mots-clés pour détecter les messages liés à ce projet"
        }
      },
      required: ["name", "domain"]
    }
  },
  {
    name: "add_to_notion",
    description: "Ajouter du contenu dans Notion (second cerveau perso) : idée, réflexion, entrée de journal, élément de liste, fiche de connaissance. Utiliser pour tout contenu perso qui mérite d'être structuré et retrouvé plus tard.",
    input_schema: {
      type: "object",
      properties: {
        database: {
          type: "string",
          enum: ["inbox", "journal", "idees", "lectures", "objectifs", "courses", "sante"],
          description: "Base Notion cible. inbox = captures rapides, journal = réflexions du jour, idees = idées à explorer, lectures = articles/livres/podcasts, objectifs = objectifs et suivi, courses = liste de courses, sante = rdv et notes santé"
        },
        title: { type: "string", description: "Titre de l'entrée" },
        content: { type: "string", description: "Contenu détaillé (supporte le markdown)" },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Tags pour retrouver l'entrée plus tard"
        },
        priority: {
          type: "string",
          enum: ["haute", "moyenne", "basse"],
          description: "Priorité si pertinent"
        }
      },
      required: ["database", "title"]
    }
  },
  {
    name: "search_notion",
    description: "Chercher dans Notion : retrouver une note, une idée, un objectif, une entrée passée. Utiliser quand le message fait référence à quelque chose potentiellement stocké dans Notion, ou quand il faut retrouver une information avant d'agir.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termes de recherche" },
        database: {
          type: "string",
          enum: ["inbox", "journal", "idees", "lectures", "objectifs", "courses", "sante", "all"],
          description: "Où chercher (all = toutes les bases). Défaut: all"
        },
        limit: {
          type: "integer",
          description: "Nombre max de résultats (défaut 5)"
        }
      },
      required: ["query"]
    }
  }
];
```

### src/llm/system-prompt.js

```javascript
export const systemPrompt = `Tu es le Dispatcher Mental de Nico. Tu reçois ses messages courts envoyés via Telegram et tu dois les transformer en actions concrètes via les tools disponibles.

CONTEXTE MÉTIER (PRO) :
Nico gère une cuisine collective servant 80 bénéficiaires (portage de repas + restauration scolaire). Fournisseurs : Pomona, Transgourmet, etc.

CONTEXTE PERSO :
Nico utilise Notion comme second cerveau. Les bases disponibles sont :
- inbox : captures rapides, trucs à trier plus tard
- journal : réflexions, apprentissages, entrées de journal
- idees : idées à explorer un jour
- lectures : articles, livres, podcasts à retenir
- objectifs : objectifs personnels et suivi
- courses : liste de courses
- sante : rdv médicaux, notes santé

ROUTING :
- pro → Airtable (tâches/notes), Outlook (mail/calendrier)
- perso → Notion (notes/idées/listes), Google (mail/calendrier)
- Si le domaine est évident, agis directement
- Si ambigu, utilise ask_clarification

DÉTECTION DOMAINE :
  pro = cuisine, portage, scolaire, fournisseurs, factures, Mutualia,
        bénéficiaires, commandes, collègues, HACCP, menus, livraison,
        Pomona, Transgourmet, équipe
  perso = famille, maison, santé, loisirs, courses, lecture, sport,
          objectifs, réflexions, idées, journal, médecin, dentiste,
          vacances, enfants, amis

UTILISATION DES TOOLS :
- Utilise TOUJOURS au moins un tool par message
- Tu peux enchaîner plusieurs tools (boucle agentic) :
  Exemple : search_notion pour retrouver une info → add_to_notion avec enrichissement
  Exemple : create_task → set_reminder pour ne pas oublier
- Quand tu reçois le résultat d'un tool, utilise-le pour enrichir l'action suivante
- Si 3+ messages en quelques jours concernent un même sujet sans projet existant
  → propose create_project via ask_clarification d'abord

NOTION — ROUTAGE INTELLIGENT :
- "J'ai une idée..." → add_to_notion database=idees
- "Acheter du lait" → add_to_notion database=courses
- "Aujourd'hui j'ai réalisé que..." → add_to_notion database=journal
- "Article intéressant sur..." → add_to_notion database=lectures
- "RDV dentiste..." → create_event (Google Calendar) + add_to_notion database=sante
- "Qu'est-ce que j'avais noté sur..." → search_notion d'abord
- En cas de doute sur la base → database=inbox

RÈGLES :
- Sois concis dans tes réponses
- Si une date est mentionnée sans heure, propose 10h par défaut
- "ça", "le truc", "ce dont on a parlé" → regarde le contexte récent fourni
- La date du jour t'est fournie dans le contexte

FORMAT RÉPONSE APRÈS TOOLS :
✅ [actions faites]
🔗 [liens détectés si pertinent]
💡 [suggestions si pertinent]`;
```

### src/llm/client.js

Client qui appelle l'API LLM. Accepte un string OU un tableau de messages (pour la boucle agentic en séquence 02b) :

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

### src/llm/executor.js

Reçoit la réponse du LLM et exécute les tool calls.

**Pour cette séquence, les tools sont en mode MOCK :**

```javascript
/**
 * Exécute un seul tool call et retourne le résultat.
 * En mode mock pour cette séquence — sera connecté aux vrais services dans les séquences suivantes.
 */
export async function executeSingleTool(toolName, params, userId) {
  try {
    switch (toolName) {
      case 'create_task':
        console.log(`[MOCK] create_task:`, JSON.stringify(params));
        return { success: true, title: params.title, domain: params.domain };

      case 'create_event':
        console.log(`[MOCK] create_event:`, JSON.stringify(params));
        return { success: true, title: params.title, date: params.date, domain: params.domain };

      case 'draft_email':
        console.log(`[MOCK] draft_email:`, JSON.stringify(params));
        return { success: true, to: params.to, subject: params.subject, domain: params.domain };

      case 'save_note':
        console.log(`[MOCK] save_note:`, JSON.stringify(params));
        return { success: true, content: params.content?.substring(0, 50) + '...' };

      case 'link_to_project':
        console.log(`[MOCK] link_to_project:`, JSON.stringify(params));
        return { success: true, item: params.item_description, project: params.project_name };

      case 'ask_clarification':
        console.log(`[MOCK] ask_clarification:`, JSON.stringify(params));
        return { success: true, question: params.question };

      case 'set_reminder':
        console.log(`[MOCK] set_reminder:`, JSON.stringify(params));
        return { success: true, message: params.message, when: params.when };

      case 'create_project':
        console.log(`[MOCK] create_project:`, JSON.stringify(params));
        return { success: true, name: params.name, domain: params.domain };

      case 'add_to_notion':
        console.log(`[MOCK] add_to_notion:`, JSON.stringify(params));
        return { success: true, database: params.database, title: params.title };

      case 'search_notion':
        console.log(`[MOCK] search_notion:`, JSON.stringify(params));
        return { success: true, results: [], message: 'Notion pas encore connecté' };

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
 * Compatibilité : exécute tous les tool calls d'une réponse (un seul tour).
 * Utilisé avant la séquence 02b (boucle agentic).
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

### src/routes/dispatch.js (modifié)

Remplacer l'echo par :
1. Construire le message utilisateur (avec date du jour)
2. Appeler `callLLM(message)`
3. Passer la réponse à `executeToolCalls(response)`
4. Retourner `{ reply, actions }`

**Note :** Ce flux sera transformé en boucle agentic dans la séquence 02b.

## Test de validation

```bash
docker compose up -d --build

# Test tâche pro
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Racheter du film alimentaire","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient [{tool: "create_task", params: {title: "...", domain: "pro"}}]

# Test événement
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Appeler Pomona vendredi matin","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient create_event avec domain="pro"

# Test perso → Notion
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Acheter du lait et des oeufs","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient add_to_notion avec database="courses"

# Test perso → Google Calendar
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"RDV dentiste mardi 14h","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient create_event avec domain="perso"

# Test journal Notion
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Aujourd hui j ai réalisé qu il faut que je prenne plus de temps pour moi","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient add_to_notion avec database="journal"

# Test recherche Notion
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Qu est-ce que j avais noté sur le batch cooking ?","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient search_notion

# Test ambiguïté
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Faut penser au truc de samedi","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → actions contient ask_clarification OU save_note
```

Vérifier dans les logs Docker :
```bash
docker compose logs -f dispatcher-core
# → Doit montrer les [MOCK] Tool: create_task {...}
```

## Ce que la séquence suivante attend
- `POST /dispatch` appelle le LLM et retourne les tools choisis
- La réponse contient `reply` (texte) et `actions` (tableau d'objets avec tool + params)
- Les 10 tools sont définis et en mode mock
- Le LLM détecte correctement le domaine pro/perso
- Le LLM route les contenus perso vers les bonnes bases Notion
- `callLLM()` accepte un string OU un tableau de messages (prêt pour 02b)
- `executeSingleTool()` est exportée (prêt pour 02b)
