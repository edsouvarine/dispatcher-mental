# Séquence 06 — CONNECTEUR AIRTABLE

## Prérequis
- Phase 1 complète (séquences 00 à 05)
- Clé API Airtable et Base ID dans .env
- Tables Airtable créées (voir ci-dessous)

## Mission
Connecter les tools `create_task`, `save_note` et `link_to_project` à Airtable **pour le domaine pro**. Quand le LLM décide de créer une tâche pro, elle apparaît vraiment dans Airtable. Les notes perso seront routées vers Notion en séquence 06b.

## Étape préalable manuelle

Créer les tables dans Airtable (si pas déjà existantes) :

**Table "Todo"** :
| Champ | Type | Notes |
|-------|------|-------|
| Titre | Single line text | Obligatoire |
| Projet | Single line text | Optionnel |
| Priorité | Single select | haute, moyenne, basse |
| Deadline | Date | Format YYYY-MM-DD |
| Domaine | Single select | pro, perso |
| Statut | Single select | à faire, en cours, fait |
| Source | Single line text | "dispatcher" pour traçabilité |

**Table "Notes"** :
| Champ | Type | Notes |
|-------|------|-------|
| Contenu | Long text | Obligatoire |
| Catégorie | Single select | idee, reflexion, reference, projet |
| Domaine | Single select | pro, perso |
| Projet lié | Single line text | Optionnel |
| Source | Single line text | "dispatcher" |

## Dépendance npm à ajouter

```bash
npm install airtable
```

## Fichier à créer

```
src/
└── connectors/
    └── airtable.js
```

## Fichier à modifier

```
src/llm/executor.js    # Remplacer les mocks par les vrais appels
```

## Specs détaillées

### src/connectors/airtable.js

```javascript
import Airtable from 'airtable';
import { config } from '../config.js';

const base = new Airtable({ apiKey: config.airtableApiKey }).base(config.airtableBaseId);

export async function createTask({ title, project, priority, due_date, domain }) {
  const fields = {
    'Titre': title,
    'Domaine': domain || 'pro',
    'Statut': 'à faire',
    'Source': 'dispatcher'
  };
  if (project) fields['Projet'] = project;
  if (priority) fields['Priorité'] = priority;
  if (due_date) fields['Deadline'] = due_date;

  const record = await base('Todo').create([{ fields }]);
  return { id: record[0].id, title };
}

export async function createNote({ content, category, domain, linked_project }) {
  const fields = {
    'Contenu': content,
    'Domaine': domain || 'pro',
    'Source': 'dispatcher'
  };
  if (category) fields['Catégorie'] = category;
  if (linked_project) fields['Projet lié'] = linked_project;

  const record = await base('Notes').create([{ fields }]);
  return { id: record[0].id };
}
```

### Modification de src/llm/executor.js

Remplacer les mocks pour les tools concernés. **Important** : `save_note` route vers Airtable pour le pro, et vers Notion pour le perso (Notion sera connecté en séquence 06b, en attendant le perso reste en mock).

```javascript
import { createTask, createNote } from '../connectors/airtable.js';

// Dans executeSingleTool() :

case 'create_task':
  if (params.domain === 'pro') {
    const taskResult = await createTask(params);
    return { success: true, ...taskResult };
  } else {
    // Perso : Notion sera connecté en 06b, mock en attendant
    console.log('[MOCK] Notion task:', params);
    return { success: true, title: params.title, service: 'notion_mock' };
  }

case 'save_note':
  if (params.domain === 'pro') {
    const noteResult = await createNote(params);
    return { success: true, ...noteResult };
  } else {
    // Perso → Notion Inbox (sera connecté en 06b)
    console.log('[MOCK] Notion note:', params);
    return { success: true, service: 'notion_mock' };
  }

case 'link_to_project':
  // Sauvegarder comme note avec le lien
  const linkResult = await createNote({
    content: `Lien: ${params.item_description} → ${params.project_name} (${params.relationship || 'lié'})`,
    category: 'reference',
    domain: 'pro',
    linked_project: params.project_name
  });
  return { success: true, ...linkResult };

case 'create_project':
  // Sauvegarder dans SQLite (toujours)
  addProject({
    name: params.name,
    domain: params.domain,
    description: params.description || '',
    keywords: JSON.stringify(params.keywords || [])
  });
  return { success: true, name: params.name, domain: params.domain };
```

**Gestion d'erreur :** Si l'appel Airtable échoue (401, 422, 429), catcher l'erreur et retourner un message clair dans la reply : "❌ Erreur Airtable : {message}". Ne pas faire crasher le service.

## Test de validation

```bash
docker compose up -d --build

# Test tâche pro → Airtable
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Acheter des gants jetables","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Vérifier dans Airtable : table Todo, nouvelle ligne
#   Titre = "Acheter des gants jetables", Domaine = "pro", Source = "dispatcher"

# Test note pro → Airtable
# Envoyer : "Noter : nouveau fournisseur bio à tester"
# → Vérifier dans Airtable : table Notes, nouvelle ligne

# Test note perso → mock (en attendant Notion en séquence 06b)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Idée : essayer le yoga le matin","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Logs : [MOCK] Notion note
# → Sera routé vers Notion après la séquence 06b

# Test create_project
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Je lance un projet formation HACCP pour l équipe","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Vérifier : sqlite3 data/dispatcher.db "SELECT * FROM projects;"
# → Nouveau projet "Formation HACCP" ou similaire
```

## Ce que la séquence suivante attend
- `create_task` (pro) écrit dans Airtable (table Todo)
- `save_note` (pro) écrit dans Airtable (table Notes)
- `save_note` (perso) est en mock (sera Notion en séquence 06b)
- `link_to_project` sauvegarde le lien comme note Airtable
- `create_project` écrit dans SQLite (table projects)
- Le connecteur gère les erreurs sans crasher
