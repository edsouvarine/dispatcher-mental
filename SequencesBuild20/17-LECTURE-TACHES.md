# Séquence 17 — LECTURE & MISE À JOUR DES TÂCHES

## Prérequis
- Séquence 06 terminée (Airtable connecté en écriture)
- Séquence 06b terminée (Notion connecté en écriture)
- Boucle agentic opérationnelle (séquence 02b)

## Mission
Ajouter deux tools `read_tasks` et `update_task` pour que le bot puisse relire les tâches depuis Airtable (pro) et Notion (perso), et les mettre à jour (statut, priorité, deadline). Fermer le cycle de vie des tâches : créer → suivre → terminer.

## Fichiers à modifier

```
src/llm/tools.js                # Ajouter read_tasks et update_task
src/llm/system-prompt.js        # Instructions de suivi de tâches
src/llm/executor.js             # Router vers Airtable ou Notion
src/connectors/airtable.js      # Ajouter lecture + update
src/connectors/notion.js        # Ajouter lecture tâches + update
```

## Specs détaillées

### Ajout dans src/llm/tools.js

```javascript
{
  name: "read_tasks",
  description: "Lire les tâches existantes. Pro → Airtable, Perso → Notion. Utiliser pour : voir ce qui est en cours, vérifier les retards, faire un point sur un projet, préparer un briefing.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        enum: ["pro", "perso", "all"],
        description: "pro → Airtable, perso → Notion, all → les deux"
      },
      filter: {
        type: "string",
        enum: ["pending", "overdue", "today", "project", "all"],
        description: "pending = à faire + en cours, overdue = deadline dépassée, today = deadline aujourd'hui, project = filtre par projet, all = toutes les tâches actives"
      },
      project: {
        type: "string",
        description: "Nom du projet (nécessaire si filter=project)"
      },
      limit: {
        type: "integer",
        description: "Nombre max de tâches (défaut 15)"
      }
    },
    required: ["domain", "filter"]
  }
},
{
  name: "update_task",
  description: "Mettre à jour une tâche existante : changer le statut (fait, en cours), la priorité, la deadline, ou le projet lié. Utiliser quand Nico dit 'c'est fait', 'reporte à...', 'c'est devenu urgent'.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        enum: ["pro", "perso"],
        description: "pro → Airtable, perso → Notion"
      },
      task_id: {
        type: "string",
        description: "ID de la tâche à modifier (récupéré via read_tasks)"
      },
      title_search: {
        type: "string",
        description: "Si pas d'ID, chercher la tâche par titre (match partiel)"
      },
      updates: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["à faire", "en cours", "fait"],
            description: "Nouveau statut"
          },
          priority: {
            type: "string",
            enum: ["haute", "moyenne", "basse"],
            description: "Nouvelle priorité"
          },
          due_date: {
            type: "string",
            description: "Nouvelle deadline (YYYY-MM-DD)"
          },
          project: {
            type: "string",
            description: "Nouveau projet lié"
          }
        }
      }
    },
    required: ["domain"]
  }
}
```

### Ajout dans src/llm/system-prompt.js

```
SUIVI DES TÂCHES :
- "Qu'est-ce qui est en retard ?" → read_tasks(filter=overdue)
- "Où en est le projet Mutualia ?" → read_tasks(filter=project, project="Mutualia")
- "Qu'est-ce que j'ai à faire aujourd'hui ?" → read_tasks(filter=today)
- "Montre mes tâches en cours" → read_tasks(filter=pending)

MISE À JOUR :
- "C'est fait pour [tâche]" → update_task(status=fait)
  → Si tu ne connais pas l'ID exact, utilise d'abord read_tasks pour trouver la tâche,
    puis update_task avec l'ID trouvé (boucle agentic)
- "Reporte la commande Pomona à lundi" → update_task(due_date=lundi)
- "C'est devenu urgent" → regarde le contexte récent pour identifier la tâche → update_task(priority=haute)
- Quand une tâche est marquée "fait", propose un suivi si pertinent :
  "✅ Tâche terminée. 💡 Tu veux que je crée un suivi ?"

BOUCLE AGENTIC TYPIQUE :
1. read_tasks → identifier la tâche
2. update_task → modifier
3. (optionnel) set_reminder ou create_task pour le suivi
```

### Ajout dans src/connectors/airtable.js

```javascript
/**
 * Lire les tâches depuis Airtable (table Todo)
 */
export async function getTasks({ filter, project, limit = 15 }) {
  const filterFormulas = [];

  // Exclure les tâches terminées (sauf si on demande tout)
  if (filter !== 'all') {
    filterFormulas.push("{Statut} != 'fait'");
  }

  if (filter === 'overdue') {
    filterFormulas.push(`IS_BEFORE({Deadline}, TODAY())`);
    filterFormulas.push(`{Deadline} != ''`);
  }

  if (filter === 'today') {
    filterFormulas.push(`IS_SAME({Deadline}, TODAY(), 'day')`);
  }

  if (filter === 'project' && project) {
    filterFormulas.push(`{Projet} = '${project}'`);
  }

  let formula = '';
  if (filterFormulas.length === 1) {
    formula = filterFormulas[0];
  } else if (filterFormulas.length > 1) {
    formula = `AND(${filterFormulas.join(', ')})`;
  }

  const options = {
    maxRecords: limit,
    sort: [
      { field: 'Priorité', direction: 'asc' },
      { field: 'Deadline', direction: 'asc' }
    ]
  };
  if (formula) options.filterByFormula = formula;

  const records = [];
  await base('Todo').select(options).eachPage((pageRecords, fetchNextPage) => {
    records.push(...pageRecords);
    fetchNextPage();
  });

  return records.map(r => ({
    id: r.id,
    title: r.get('Titre'),
    project: r.get('Projet') || null,
    priority: r.get('Priorité') || 'moyenne',
    due_date: r.get('Deadline') || null,
    status: r.get('Statut') || 'à faire',
    domain: r.get('Domaine') || 'pro',
    source: r.get('Source')
  }));
}

/**
 * Mettre à jour une tâche Airtable
 */
export async function updateAirtableTask(taskId, updates) {
  const fields = {};
  if (updates.status) fields['Statut'] = updates.status;
  if (updates.priority) fields['Priorité'] = updates.priority;
  if (updates.due_date) fields['Deadline'] = updates.due_date;
  if (updates.project) fields['Projet'] = updates.project;

  const record = await base('Todo').update(taskId, fields);
  return {
    id: record.id,
    title: record.get('Titre'),
    status: record.get('Statut')
  };
}

/**
 * Chercher une tâche par titre (match partiel)
 */
export async function findTaskByTitle(titleSearch) {
  const formula = `FIND(LOWER("${titleSearch.toLowerCase()}"), LOWER({Titre})) > 0`;

  const records = [];
  await base('Todo').select({
    filterByFormula: formula,
    maxRecords: 5,
    sort: [{ field: 'Deadline', direction: 'desc' }]
  }).eachPage((pageRecords, fetchNextPage) => {
    records.push(...pageRecords);
    fetchNextPage();
  });

  return records.map(r => ({
    id: r.id,
    title: r.get('Titre'),
    status: r.get('Statut'),
    priority: r.get('Priorité'),
    due_date: r.get('Deadline')
  }));
}
```

### Ajout dans src/connectors/notion.js

```javascript
/**
 * Lire les tâches depuis Notion (Inbox avec filtre tâches)
 */
export async function getNotionTasks({ filter, project, limit = 15 }) {
  const databaseId = DB_MAP.inbox;
  if (!databaseId) throw new Error('Base Notion Inbox non configurée');

  const filters = [];

  // Filtre de base : entrées non complétées
  // (adapte selon les propriétés réelles de ta base Inbox)

  if (filter === 'overdue') {
    filters.push({
      property: 'Date',
      date: { before: new Date().toISOString().split('T')[0] }
    });
  }

  if (filter === 'today') {
    const today = new Date().toISOString().split('T')[0];
    filters.push({
      property: 'Date',
      date: { equals: today }
    });
  }

  const queryOptions = {
    database_id: databaseId,
    page_size: limit,
    sorts: [{ timestamp: 'created_time', direction: 'descending' }]
  };

  if (filters.length === 1) {
    queryOptions.filter = filters[0];
  } else if (filters.length > 1) {
    queryOptions.filter = { and: filters };
  }

  const response = await notion.databases.query(queryOptions);

  return response.results.map(page => {
    const titleProp = page.properties?.Name;
    let title = 'Sans titre';
    if (titleProp?.title?.[0]?.text?.content) {
      title = titleProp.title[0].text.content;
    }

    return {
      id: page.id,
      title,
      priority: page.properties?.Priorité?.select?.name || null,
      tags: page.properties?.Tags?.multi_select?.map(s => s.name) || [],
      date: page.properties?.Date?.date?.start || null,
      url: page.url
    };
  });
}

/**
 * Mettre à jour une page Notion
 */
export async function updateNotionPage(pageId, updates) {
  const properties = {};

  if (updates.priority) {
    properties['Priorité'] = { select: { name: updates.priority } };
  }

  if (updates.due_date) {
    properties['Date'] = { date: { start: updates.due_date } };
  }

  if (updates.status === 'fait') {
    // Si la base a un checkbox "Acheté" ou "Fait"
    // Adapter selon la structure réelle
    properties['Acheté'] = { checkbox: true };
  }

  const response = await notion.pages.update({
    page_id: pageId,
    properties
  });

  return {
    id: response.id,
    url: response.url
  };
}
```

### Modification de src/llm/executor.js

```javascript
import { getTasks, updateAirtableTask, findTaskByTitle } from '../connectors/airtable.js';
import { getNotionTasks, updateNotionPage } from '../connectors/notion.js';

// Dans executeSingleTool() :

case 'read_tasks':
  const allTasks = [];

  if (params.domain === 'pro' || params.domain === 'all') {
    const proTasks = await getTasks(params);
    allTasks.push(...proTasks.map(t => ({ ...t, source: 'airtable' })));
  }

  if (params.domain === 'perso' || params.domain === 'all') {
    const persoTasks = await getNotionTasks(params);
    allTasks.push(...persoTasks.map(t => ({ ...t, source: 'notion' })));
  }

  return { success: true, count: allTasks.length, tasks: allTasks };

case 'update_task':
  // Si pas d'ID, chercher par titre d'abord
  if (!params.task_id && params.title_search) {
    if (params.domain === 'pro') {
      const found = await findTaskByTitle(params.title_search);
      if (found.length === 0) {
        return { success: false, error: `Aucune tâche trouvée pour "${params.title_search}"` };
      }
      if (found.length > 1) {
        return {
          success: false,
          error: 'Plusieurs tâches correspondent',
          matches: found,
          message: 'Précise laquelle tu veux modifier'
        };
      }
      params.task_id = found[0].id;
    }
  }

  if (!params.task_id) {
    return { success: false, error: 'Impossible d\'identifier la tâche. Utilise read_tasks d\'abord.' };
  }

  if (params.domain === 'pro') {
    const result = await updateAirtableTask(params.task_id, params.updates);
    return { success: true, service: 'airtable', ...result };
  } else {
    const result = await updateNotionPage(params.task_id, params.updates);
    return { success: true, service: 'notion', ...result };
  }
```

## Exemples de boucles agentic

### Revue des tâches en retard
```
Nico : "Qu'est-ce qui est en retard ?"

Tour 1 → read_tasks(domain=all, filter=overdue)
Résultat : 3 tâches pro + 1 perso en retard

Tour 2 → LLM formate et propose des actions :
📋 *Tâches en retard*

🔴 PRO (Airtable)
• "Commander barquettes alu" — deadline 12/06 (+3 jours)
  → Reporte à demain ? Ou c'est fait ?
• "Relancer Transgourmet facture" — deadline 10/06 (+5 jours)
  → ⚠️ 5 jours de retard, tu veux que je prépare un mail ?
• "Évaluation Mutualia doc manquants" — deadline 14/06 (+1 jour)
  🔗 Projet Mutualia

🟡 PERSO (Notion)
• "Prendre RDV kiné" — noté il y a 2 semaines
  → Tu veux que je crée un rappel ?
```

### Fermer une tâche + suivi
```
Nico : "C'est fait pour la commande Pomona"

Tour 1 → read_tasks(domain=pro, filter=pending) — chercher la tâche
Résultat : trouvé "Commander chez Pomona" (id: rec123)

Tour 2 → update_task(domain=pro, task_id=rec123, updates={status: "fait"})
Résultat : ✅ mis à jour

Tour 3 → LLM propose un suivi :
✅ "Commander chez Pomona" → fait
💡 Tu veux un rappel pour vérifier la livraison ?
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Lire les tâches en cours
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Montre-moi mes tâches en cours","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → read_tasks(domain=all, filter=pending)

# Test 2 : Tâches d'un projet
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Où en est le projet Mutualia ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → read_tasks(domain=pro, filter=project, project="Mutualia")

# Test 3 : Marquer comme fait (boucle agentic)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"La commande Pomona c est fait","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Tour 1: read_tasks pour trouver → Tour 2: update_task(status=fait)

# Test 4 : Tâches en retard
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Qu est-ce qui est en retard ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → read_tasks(domain=all, filter=overdue)

# Vérifier dans Airtable que le statut a bien changé
```

## Ce que la séquence suivante attend
- `read_tasks` lit depuis Airtable (pro) et Notion (perso) avec filtres
- `update_task` modifie statut, priorité, deadline dans Airtable et Notion
- La boucle agentic permet : lire → identifier → modifier → proposer suivi
- Le cycle de vie des tâches est complet : créer → suivre → terminer
