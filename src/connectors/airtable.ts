import Airtable from 'airtable';
import { CONFIG } from '../config/index.js';

// Initialisation conditionnelle
let base = null;
if (CONFIG.airtableApiKey && CONFIG.airtableBaseId) {
  base = new Airtable({ apiKey: CONFIG.airtableApiKey }).base(CONFIG.airtableBaseId);
}

export async function createTask({ title, project, priority, due_date, domain }) {
  if (!base) {
    throw new Error('Airtable not configured');
  }
  
  const fields = {
    'Titre': title,
    'Domaine': domain || 'pro',
    'Statut': 'à faire',
    'Source': 'dispatcher'
  };
  
  if (project) fields['Projet'] = project;
  if (priority) fields['Priorité'] = priority;
  if (due_date) fields['Deadline'] = due_date;
  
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
