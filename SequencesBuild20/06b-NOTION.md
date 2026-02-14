# Séquence 06b — CONNECTEUR NOTION (perso)

## Prérequis
- Séquence 06 terminée (Airtable opérationnel pour le pro)
- Clé API Notion et IDs des bases dans .env
- Bases Notion créées et partagées avec l'intégration (voir étape préalable)

## Mission
Connecter les tools `add_to_notion`, `search_notion`, `save_note` (perso) et `create_task` (perso) à Notion. Notion devient le second cerveau de Nico pour tout le domaine perso.

## Étape préalable manuelle

### 1. Créer l'intégration Notion

1. Aller sur https://www.notion.so/my-integrations
2. "New integration" → nom : "Dispatcher Mental"
3. Capabilities : Read content, Insert content, Update content
4. Copier le "Internal Integration Secret" → `NOTION_API_KEY`

### 2. Créer les bases Notion

Créer 7 bases de données dans Notion. Pour chaque base, cliquer "..." → "Add connections" → sélectionner "Dispatcher Mental".

**Base "Inbox"** (captures rapides) :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | Titre de l'entrée |
| Tags | Multi-select | Tags libres |
| Priorité | Select | haute, moyenne, basse |
| Source | Select | dispatcher, manual |
| Date | Date | Date de création |

**Base "Journal"** (réflexions quotidiennes) :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | Titre / date |
| Tags | Multi-select | Tags libres |
| Humeur | Select | 😊 😐 😔 (optionnel) |
| Source | Select | dispatcher, manual |

**Base "Idées"** :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | L'idée en une phrase |
| Tags | Multi-select | Catégorisation |
| Statut | Select | à explorer, en cours, réalisé, abandonné |
| Priorité | Select | haute, moyenne, basse |
| Source | Select | dispatcher, manual |

**Base "Lectures"** (articles, livres, podcasts) :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | Titre de la ressource |
| Type | Select | article, livre, podcast, vidéo |
| Tags | Multi-select | Thèmes |
| Statut | Select | à lire, en cours, lu |
| Source | Select | dispatcher, manual |

**Base "Objectifs"** :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | L'objectif |
| Échéance | Date | Date cible |
| Statut | Select | défini, en cours, atteint, reporté |
| Priorité | Select | haute, moyenne, basse |
| Source | Select | dispatcher, manual |

**Base "Courses"** :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | L'article à acheter |
| Catégorie | Select | alimentaire, hygiène, maison, autre |
| Acheté | Checkbox | Cocher quand fait |
| Source | Select | dispatcher, manual |

**Base "Santé"** :
| Propriété | Type | Notes |
|-----------|------|-------|
| Name | Title | Type de RDV ou note |
| Date | Date | Date du RDV |
| Praticien | Rich text | Nom du praticien |
| Tags | Multi-select | dentiste, médecin, kiné, etc. |
| Source | Select | dispatcher, manual |

### 3. Récupérer les IDs des bases

Pour chaque base Notion :
1. Ouvrir la base en pleine page
2. L'URL ressemble à : `https://www.notion.so/WORKSPACE/DATABASE_ID?v=...`
3. Copier le DATABASE_ID (32 caractères hexadécimaux)
4. Mettre dans `.env` :

```env
NOTION_DB_INBOX=abc123...
NOTION_DB_JOURNAL=def456...
NOTION_DB_IDEES=ghi789...
NOTION_DB_LECTURES=jkl012...
NOTION_DB_OBJECTIFS=mno345...
NOTION_DB_COURSES=pqr678...
NOTION_DB_SANTE=stu901...
```

## Dépendance npm à ajouter

```bash
npm install @notionhq/client
```

## Fichiers à créer

```
src/
└── connectors/
    └── notion.js
```

## Fichier à modifier

```
src/llm/executor.js    # Connecter add_to_notion, search_notion, et router save_note/create_task perso
```

## Specs détaillées

### src/connectors/notion.js

```javascript
import { Client } from '@notionhq/client';
import { config } from '../config.js';

const notion = new Client({ auth: config.notionApiKey });

// Mapping nom de base → ID Notion
const DB_MAP = config.notionDatabases;

/**
 * Ajouter une entrée dans une base Notion
 */
export async function addToNotion({ database, title, content, tags, priority }) {
  const databaseId = DB_MAP[database];
  if (!databaseId) {
    throw new Error(`Base Notion inconnue: ${database}. Bases disponibles: ${Object.keys(DB_MAP).join(', ')}`);
  }

  // Construire les propriétés selon la base
  const properties = {
    'Name': {
      title: [{ text: { content: title } }]
    }
  };

  // Ajouter Source = dispatcher pour toutes les bases
  properties['Source'] = {
    select: { name: 'dispatcher' }
  };

  // Tags (si la base les supporte)
  if (tags && tags.length > 0) {
    properties['Tags'] = {
      multi_select: tags.map(t => ({ name: t }))
    };
  }

  // Priorité (si la base la supporte et si fournie)
  if (priority && ['inbox', 'idees', 'objectifs'].includes(database)) {
    properties['Priorité'] = {
      select: { name: priority }
    };
  }

  // Date pour les bases qui en ont
  if (['journal', 'sante'].includes(database)) {
    properties['Date'] = {
      date: { start: new Date().toISOString().split('T')[0] }
    };
  }

  // Propriétés spécifiques par base
  if (database === 'courses') {
    properties['Acheté'] = { checkbox: false };
  }

  if (database === 'idees') {
    properties['Statut'] = { select: { name: 'à explorer' } };
  }

  if (database === 'lectures') {
    properties['Statut'] = { select: { name: 'à lire' } };
  }

  if (database === 'objectifs') {
    properties['Statut'] = { select: { name: 'défini' } };
  }

  // Construire les blocs de contenu (body de la page)
  const children = [];
  if (content) {
    // Découper le contenu en paragraphes
    const paragraphs = content.split('\n').filter(p => p.trim());
    for (const para of paragraphs) {
      children.push({
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ text: { content: para } }]
        }
      });
    }
  }

  const response = await notion.pages.create({
    parent: { database_id: databaseId },
    properties,
    children: children.length > 0 ? children : undefined
  });

  return {
    id: response.id,
    url: response.url,
    database,
    title
  };
}

/**
 * Chercher dans Notion
 */
export async function searchNotion({ query, database, limit }) {
  const maxResults = limit || 5;

  if (database && database !== 'all') {
    // Recherche dans une base spécifique
    const databaseId = DB_MAP[database];
    if (!databaseId) {
      throw new Error(`Base Notion inconnue: ${database}`);
    }

    const response = await notion.databases.query({
      database_id: databaseId,
      filter: {
        property: 'Name',
        title: {
          contains: query
        }
      },
      page_size: maxResults,
      sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }]
    });

    return formatSearchResults(response.results);
  } else {
    // Recherche globale dans tout le workspace
    const response = await notion.search({
      query: query,
      page_size: maxResults,
      sort: {
        direction: 'descending',
        timestamp: 'last_edited_time'
      }
    });

    return formatSearchResults(response.results);
  }
}

/**
 * Formater les résultats de recherche pour les rendre lisibles par le LLM
 */
function formatSearchResults(results) {
  return results.map(page => {
    // Extraire le titre
    const titleProp = page.properties?.Name || page.properties?.title;
    let title = 'Sans titre';
    if (titleProp?.title?.[0]?.text?.content) {
      title = titleProp.title[0].text.content;
    }

    // Extraire quelques propriétés utiles
    const props = {};
    for (const [key, value] of Object.entries(page.properties || {})) {
      if (key === 'Name') continue;
      if (value.type === 'select' && value.select) {
        props[key] = value.select.name;
      }
      if (value.type === 'multi_select') {
        props[key] = value.multi_select.map(s => s.name).join(', ');
      }
      if (value.type === 'date' && value.date) {
        props[key] = value.date.start;
      }
      if (value.type === 'checkbox') {
        props[key] = value.checkbox;
      }
    }

    return {
      id: page.id,
      title,
      url: page.url,
      lastEdited: page.last_edited_time,
      properties: props
    };
  });
}

/**
 * Ajouter une tâche perso dans Notion (base Inbox avec priorité)
 * Utilisé quand create_task domain=perso
 */
export async function createNotionTask({ title, project, priority, due_date }) {
  return addToNotion({
    database: 'inbox',
    title: title,
    content: project ? `Projet: ${project}` : undefined,
    tags: project ? [project] : [],
    priority: priority || 'moyenne'
  });
}
```

### Modification de src/llm/executor.js

Remplacer les mocks pour les tools Notion et router le perso :

```javascript
import { addToNotion, searchNotion, createNotionTask } from '../connectors/notion.js';

// Dans executeSingleTool() :

case 'create_task':
  if (params.domain === 'pro') {
    const taskResult = await createTask(params);  // Airtable (séquence 06)
    return { success: true, service: 'airtable', ...taskResult };
  } else {
    const taskResult = await createNotionTask(params);
    return { success: true, service: 'notion', ...taskResult };
  }

case 'save_note':
  if (params.domain === 'pro') {
    const noteResult = await createNote(params);  // Airtable (séquence 06)
    return { success: true, service: 'airtable', ...noteResult };
  } else {
    const noteResult = await addToNotion({
      database: 'inbox',
      title: params.content.substring(0, 80),
      content: params.content,
      tags: params.linked_project ? [params.linked_project] : []
    });
    return { success: true, service: 'notion', ...noteResult };
  }

case 'add_to_notion':
  const notionResult = await addToNotion(params);
  return { success: true, ...notionResult };

case 'search_notion':
  const searchResults = await searchNotion(params);
  return {
    success: true,
    count: searchResults.length,
    results: searchResults
  };
```

**Gestion d'erreur :** Si l'appel Notion échoue, catcher l'erreur et retourner "❌ Erreur Notion : {message}". Ne pas faire crasher le service.

```javascript
case 'add_to_notion':
  try {
    const notionResult = await addToNotion(params);
    return { success: true, ...notionResult };
  } catch (err) {
    console.error('[NOTION] Error:', err.message);
    return { success: false, error: `Erreur Notion: ${err.message}` };
  }
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Ajout dans Inbox
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Penser à appeler maman dimanche","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Vérifier dans Notion : base Inbox, nouvelle page "Appeler maman dimanche"
# → Source = dispatcher

# Test 2 : Liste de courses
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Acheter du lait, des oeufs et du beurre","userId":"nico","timestamp":"2025-06-15T10:05:00"}'
# → Vérifier dans Notion : base Courses
# → Le LLM peut créer 1 entrée groupée ou 3 entrées séparées

# Test 3 : Entrée journal
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Aujourd hui bonne journée, j ai réussi à tout boucler avant 17h","userId":"nico","timestamp":"2025-06-15T17:00:00"}'
# → Vérifier dans Notion : base Journal, nouvelle page avec le contenu

# Test 4 : Idée
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Idée : essayer le batch cooking le dimanche","userId":"nico","timestamp":"2025-06-15T10:10:00"}'
# → Vérifier dans Notion : base Idées, Statut = "à explorer"

# Test 5 : Recherche Notion (boucle agentic)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Qu est-ce que j avais noté comme idées récemment ?","userId":"nico","timestamp":"2025-06-15T10:15:00"}'
# → Le LLM appelle search_notion
# → Tour 1 : search_notion → résultats
# → Tour 2 : Le LLM formule une réponse avec les résultats trouvés

# Test 6 : save_note perso → Notion (pas Airtable)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Note perso : le kiné m a dit de faire des étirements tous les matins","userId":"nico","timestamp":"2025-06-15T10:20:00"}'
# → Vérifier dans Notion (Inbox ou Sante), PAS dans Airtable

# Test 7 : Que le pro continue d'aller dans Airtable
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Commander des barquettes alu chez Transgourmet","userId":"nico","timestamp":"2025-06-15T10:25:00"}'
# → Vérifier dans Airtable : table Todo
```

## Ce que la séquence suivante attend
- `add_to_notion` écrit dans la bonne base Notion selon le paramètre `database`
- `search_notion` retourne des résultats formatés que le LLM peut utiliser (boucle agentic)
- `save_note` (perso) route vers Notion Inbox
- `create_task` (perso) route vers Notion Inbox
- `save_note` (pro) continue de router vers Airtable
- Le connecteur gère les erreurs sans crasher
- Le routing pro/perso est complet pour les notes et tâches :
  - Pro → Airtable
  - Perso → Notion
