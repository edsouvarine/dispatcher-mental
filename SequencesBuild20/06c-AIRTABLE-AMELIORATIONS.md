# Séquence 06c — AIRTABLE AMÉLIORATIONS

## Prérequis
- Séquence 06 complète (connecteur Airtable fonctionnel)
- Tables Todo et Notes existantes dans Airtable

## Mission
Trois améliorations ciblées d'Airtable :
1. **Statut archive** : remplacer la suppression brutale par un cycle de vie (actif → fait → archivé)
2. **Tags multi-select** : catégorisation par tags dans Todo et Notes, comme Notion
3. **Colonnes dynamiques** : le dispatcher peut créer de nouveaux champs via l'API sur demande

## Étapes préalables manuelles (Airtable UI)

Ajouter dans la table **Todo** :
| Champ | Type | Options |
|-------|------|---------|
| `Tags` | Multi-select | pro, urgent, suivi, achat, réunion, admin, RH, livraison |
| `Archivé` | Checkbox | — |

Ajouter dans la table **Notes** :
| Champ | Type | Options |
|-------|------|---------|
| `Tags` | Multi-select | pro, info, réglementaire, fournisseur, idée, référence |
| `Archivé` | Checkbox | — |

> **Note** : Les formulas et rollups ne peuvent pas être créés via l'API Airtable.
> Les champs simples (texte, select, date, checkbox, number) peuvent l'être.

## Fichiers à modifier

```
src/connectors/airtable.ts      # Ajout tags, archivage, gestion colonnes
src/llm/tools.ts                # Nouveaux tools : archive_task, update_task_status
src/llm/executor.ts             # Câblage des nouveaux tools
src/llm/system-prompt.ts        # Instructions archivage et tags
```

## Specs détaillées

### src/connectors/airtable.ts — ajouts

```typescript
/**
 * Archive un enregistrement (coche la case Archivé)
 * au lieu de le supprimer
 */
export async function archiveRecord(table: 'Todo' | 'Notes', recordId: string) {
  const base = getBase();
  await base(table).update(recordId, { 'Archivé': true });
  return { success: true, id: recordId, archived: true };
}

/**
 * Met à jour le statut d'une tâche
 */
export async function updateTaskStatus(recordId: string, statut: string) {
  const base = getBase();
  await base('Todo').update(recordId, { 'Statut': statut });
  return { success: true, id: recordId, statut };
}

/**
 * Récupère les tâches actives (non archivées)
 */
export async function getActiveTasks(domain?: string) {
  const base = getBase();
  let filter = "NOT({Archivé})";
  if (domain) filter = `AND(NOT({Archivé}), {Domaine}='${domain}')`;

  const records = await base('Todo').select({
    filterByFormula: filter,
    sort: [{ field: 'Priorité', direction: 'desc' }],
    maxRecords: 50
  }).firstPage();

  return records.map(r => ({
    id: r.id,
    titre: r.fields['Titre'],
    statut: r.fields['Statut'],
    priorité: r.fields['Priorité'],
    projet: r.fields['Projet'],
    deadline: r.fields['Deadline'],
    tags: r.fields['Tags'] || []
  }));
}

/**
 * Crée un champ dans une table Airtable via l'API Meta
 * Uniquement pour les types simples (single_line_text, multi_select, date, checkbox, number)
 */
export async function createField(
  tableId: string,
  name: string,
  type: 'singleLineText' | 'multipleSelects' | 'date' | 'checkbox' | 'number',
  options?: { choices?: Array<{ name: string; color?: string }> }
) {
  const response = await fetch(
    `https://api.airtable.com/v0/meta/bases/${CONFIG.airtableBaseId}/tables/${tableId}/fields`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.airtableApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name, type, options })
    }
  );

  if (!response.ok) {
    const err = await response.json() as { error?: { message?: string } };
    throw new Error(err.error?.message || `Erreur Airtable Meta: ${response.status}`);
  }
  return response.json();
}
```

### Modifier createTask() pour inclure les tags

```typescript
export async function createTask({ title, project, priority, due_date, domain, tags }) {
  const fields: any = {
    'Titre': title,
    'Domaine': domain || 'pro',
    'Statut': 'à faire',
    'Source': 'dispatcher'
  };
  if (project)  fields['Projet']   = project;
  if (priority) fields['Priorité'] = priority;
  if (due_date) fields['Deadline'] = due_date;
  if (tags && tags.length > 0) fields['Tags'] = tags;

  const record = await base('Todo').create([{ fields }]);
  return { id: record[0].id, title };
}
```

### Nouveaux tools dans src/llm/tools.ts

```typescript
{
  name: "archive_item",
  description: "Archiver une tâche ou note Airtable au lieu de la supprimer. Utiliser quand le travail est fait ou l'info obsolète. Ne jamais supprimer — toujours archiver.",
  input_schema: {
    type: "object",
    properties: {
      record_id:  { type: "string", description: "ID Airtable de l'enregistrement" },
      table:      { type: "string", enum: ["Todo", "Notes"], description: "Table concernée" }
    },
    required: ["record_id", "table"]
  }
},
{
  name: "update_task_status",
  description: "Changer le statut d'une tâche Airtable (à faire → en cours → fait → archivé)",
  input_schema: {
    type: "object",
    properties: {
      record_id: { type: "string", description: "ID Airtable de la tâche" },
      statut:    { type: "string", enum: ["à faire", "en cours", "fait", "archivé"] }
    },
    required: ["record_id", "statut"]
  }
}
```

### Ajout dans src/llm/system-prompt.ts

```
AIRTABLE — CYCLE DE VIE :
- JAMAIS supprimer manuellement = risque de perte. Toujours utiliser archive_item
- Cycle normal : "à faire" → "en cours" → "fait" → archivé
- Si l'utilisateur dit "c'est fait", "terminé", "supprime ça" → update_task_status(fait) puis archive_item
- Si l'utilisateur demande à créer une nouvelle colonne → explain que c'est faisable via API
  pour les types simples (texte, select, date, case à cocher, nombre)

TAGS AIRTABLE :
- Utilise les tags pour catégoriser les tâches et notes pro
- Exemples : urgent, suivi, achat, réunion, admin, livraison, RH, réglementaire
- Ajoute toujours 1-3 tags pertinents lors de la création
```

## Test de validation

```bash
# Test 1 : Créer tâche avec tags
# Message : "Tâche urgente : appeler Pomona pour la commande de lundi"
# → create_task avec tags=["urgent", "achat", "livraison"]
# → Vérifier dans Airtable : colonne Tags remplie

# Test 2 : Archiver au lieu de supprimer
# Message : "La tâche de commande Pomona c'est fait, archive-la"
# → update_task_status(fait) → archive_item
# → Vérifier dans Airtable : case Archivé cochée, ligne toujours présente

# Test 3 : Filtrage des actifs
# Message : "Quelles sont mes tâches en cours ?"
# → getActiveTasks() → liste sans les archivées
```

## Ce que la séquence suivante attend
- createTask() accepte un paramètre `tags`
- archive_item() et update_task_status() disponibles comme tools LLM
- getActiveTasks() filtre automatiquement les archivés
- Le dispatcher ne propose plus jamais de "supprimer" une tâche
