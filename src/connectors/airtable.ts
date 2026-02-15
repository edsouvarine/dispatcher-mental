import Airtable from 'airtable';
import { CONFIG } from '../config/index.js';

// Initialisation conditionnelle
let base = null;
if (CONFIG.airtableApiKey && CONFIG.airtableBaseId) {
  base = new Airtable({ apiKey: CONFIG.airtableApiKey }).base(CONFIG.airtableBaseId);
}

export async function createTask({ title, project, priority, due_date, domain, tags }) {
  if (!base) {
    throw new Error('Airtable not configured');
  }

  const fields: any = {
    'Titre': title,
    'Domaine': domain || 'pro',
    'Statut': 'à faire',
    'Source': 'dispatcher'
  };

  if (project) fields['Projet'] = project;
  if (priority) fields['Priorité'] = priority;
  if (due_date) fields['Deadline'] = due_date;
  if (tags && tags.length > 0) fields['Tags'] = tags;

  try {
    const records = await base('Todo').create([{ fields }]);
    return {
      id: records[0].id,
      title,
      url: `https://airtable.com/${CONFIG.airtableBaseId}/${records[0].id}`
    };
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'airtable_create_task_error',
      error: err.message
    }));
    throw new Error(`Airtable: ${err.message}`);
  }
}

export async function createNote({ content, category, domain, linked_project }) {
  if (!base) {
    throw new Error('Airtable not configured');
  }
  
  const fields = {
    'Contenu': content,
    'Domaine': domain || 'pro',
    'Source': 'dispatcher'
  };
  
  if (category) fields['Catégorie'] = category;
  if (linked_project) fields['Projet lié'] = linked_project;
  
  try {
    const records = await base('Notes').create([{ fields }]);
    return { 
      id: records[0].id,
      url: `https://airtable.com/${CONFIG.airtableBaseId}/${records[0].id}`
    };
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'airtable_create_note_error',
      error: err.message
    }));
    throw new Error(`Airtable: ${err.message}`);
  }
}

/**
 * Lit les tâches depuis Airtable avec filtres
 */
export async function getTasks({
  filter,
  project,
  limit = 15
}: {
  filter: 'pending' | 'overdue' | 'today' | 'project' | 'all';
  project?: string;
  limit?: number;
}) {
  if (!base) return [];

  const conditions: string[] = ['NOT({Archivé})'];

  if (filter !== 'all') {
    conditions.push("NOT({Statut} = 'fait')");
  }
  if (filter === 'overdue') {
    conditions.push("IS_BEFORE({Deadline}, TODAY())");
    conditions.push("{Deadline} != ''");
  }
  if (filter === 'today') {
    conditions.push("IS_SAME({Deadline}, TODAY(), 'day')");
  }
  if (filter === 'project' && project) {
    conditions.push(`FIND(LOWER("${project.toLowerCase()}"), LOWER({Projet})) > 0`);
  }

  const formula = conditions.length === 1 ? conditions[0] : `AND(${conditions.join(', ')})`;

  try {
    const records = await base('Todo').select({
      filterByFormula: formula,
      maxRecords: limit,
      sort: [{ field: 'Deadline', direction: 'asc' }]
    }).firstPage();

    return records.map(r => ({
      id: r.id,
      title: r.fields['Titre'] as string,
      project: r.fields['Projet'] as string || null,
      priority: r.fields['Priorité'] as string || 'moyenne',
      due_date: r.fields['Deadline'] as string || null,
      status: r.fields['Statut'] as string || 'à faire',
      tags: r.fields['Tags'] as string[] || []
    }));
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', event: 'airtable_get_tasks_error', error: err.message }));
    return [];
  }
}

/**
 * Met à jour une tâche Airtable (statut, priorité, deadline, projet)
 */
export async function updateAirtableTask(
  taskId: string,
  updates: { status?: string; priority?: string; due_date?: string; project?: string }
) {
  if (!base) throw new Error('Airtable not configured');

  const fields: any = {};
  if (updates.status)   fields['Statut']   = updates.status;
  if (updates.priority) fields['Priorité'] = updates.priority;
  if (updates.due_date) fields['Deadline'] = updates.due_date;
  if (updates.project)  fields['Projet']   = updates.project;

  const record = await base('Todo').update(taskId, fields);
  return {
    id: record.id,
    title: record.fields['Titre'] as string,
    status: record.fields['Statut'] as string
  };
}

/**
 * Cherche une tâche par titre (match partiel, insensible à la casse)
 */
export async function findTaskByTitle(titleSearch: string) {
  if (!base) return [];

  const formula = `AND(NOT({Archivé}), FIND(LOWER("${titleSearch.toLowerCase()}"), LOWER({Titre})) > 0)`;

  try {
    const records = await base('Todo').select({
      filterByFormula: formula,
      maxRecords: 5,
      sort: [{ field: 'Deadline', direction: 'asc' }]
    }).firstPage();

    return records.map(r => ({
      id: r.id,
      title: r.fields['Titre'] as string,
      status: r.fields['Statut'] as string,
      priority: r.fields['Priorité'] as string,
      due_date: r.fields['Deadline'] as string || null
    }));
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', event: 'airtable_find_task_error', error: err.message }));
    return [];
  }
}

/**
 * Archive un enregistrement (coche la case Archivé) au lieu de le supprimer
 */
export async function archiveRecord(table: 'Todo' | 'Notes', recordId: string) {
  if (!base) throw new Error('Airtable not configured');
  await base(table).update(recordId, { 'Archivé': true });
  return { success: true, id: recordId, archived: true };
}

/**
 * Met à jour le statut d'une tâche
 */
export async function updateTaskStatus(recordId: string, statut: string) {
  if (!base) throw new Error('Airtable not configured');
  await base('Todo').update(recordId, { 'Statut': statut });
  return { success: true, id: recordId, statut };
}

/**
 * Récupère les tâches actives (non archivées)
 */
export async function getActiveTasks(domain?: string) {
  if (!base) return [];

  let filter = 'NOT({Archivé})';
  if (domain) filter = `AND(NOT({Archivé}), {Domaine}='${domain}')`;

  try {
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
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', event: 'airtable_get_tasks_error', error: err.message }));
    return [];
  }
}

/**
 * Crée un champ dans une table Airtable via l'API Meta
 * Uniquement pour les types simples (singleLineText, multipleSelects, date, checkbox, number)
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

export async function getActiveProjectsFromAirtable() {
  if (!base) return [];
  
  try {
    const records = await base('Projets')
      .select({
        filterByFormula: '{Statut} = "actif"',
        maxRecords: 100
      })
      .all();
    
    return records.map(r => ({
      id: r.id,
      name: r.get('Nom'),
      domain: r.get('Domaine'),
      description: r.get('Description'),
      keywords: r.get('Mots-clés')
    }));
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'airtable_get_projects_error',
      error: err.message
    }));
    return [];
  }
}
