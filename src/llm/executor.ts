import { callLLM } from './client.js';
import { CONFIG } from '../config/index.js';
import { addReminder } from '../db/reminders.js';
import { createTask, createNote, archiveRecord, updateTaskStatus, getTasks, updateAirtableTask, findTaskByTitle } from '../connectors/airtable.js';
import { createOutlookEvent, createOutlookDraft } from '../connectors/msgraph-calendar.js';
import { createGoogleEvent } from '../connectors/google-calendar.js';
import { createGmailDraft } from '../connectors/google-mail.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { resolveDate } from '../utils/dates.js';
import { addProject, getActiveProjects } from '../db/projects.js';
import { addToNotion, searchNotion, getNotionTasks, updateNotionPage } from '../connectors/notion.js';
import { executeInSandbox, executeInSandboxFallback } from '../sandbox/executor.js';
import { saveScript, updateScriptStats } from '../db/scripts.js';
import dayjs from 'dayjs';

/**
 * Exécute tous les tool calls d'une réponse (mode compatibilité - un seul tour)
 * Utilisé avant la boucle agentic ou pour les cas simples
 */
export async function executeToolCalls(response, userId) {
  const actions = [];
  const textParts = [];
  
  for (const block of response.content) {
    if (block.type === 'text') {
      textParts.push(block.text);
    }
    
    if (block.type === 'tool_use') {
      console.log(JSON.stringify({
        level: 'info',
        event: 'tool_execution',
        tool: block.name,
        params: block.input
      }));
      
      try {
        const result = await executeSingleTool(block.name, block.input, userId);
        actions.push({
          tool: block.name,
          params: block.input,
          result: result
        });
      } catch (err) {
        console.error(JSON.stringify({
          level: 'error',
          event: 'tool_error',
          tool: block.name,
          error: err.message
        }));
        
        actions.push({
          tool: block.name,
          params: block.input,
          result: { success: false, error: err.message }
        });
      }
    }
  }
  
  return {
    reply: textParts.join('\n') || '✅ Actions traitées',
    actions
  };
}

/**
 * Exécute un seul tool call et retourne le résultat
 * Exportée pour utilisation dans la boucle agentic
 * 
 * @param toolName - Nom du tool à exécuter
 * @param params - Paramètres du tool
 * @param userId - ID utilisateur (pour les tools qui en ont besoin)
 * @returns Résultat de l'exécution
 */
export async function executeSingleTool(toolName: string, params: any, userId: string) {
  console.log(`[TOOL] Executing: ${toolName}`, JSON.stringify(params).substring(0, 200));
  
  try {
    switch (toolName) {
      case 'create_task':
        return await executeCreateTask(params);
        
      case 'create_event':
        return await executeCreateEvent(params);
        
      case 'draft_email':
        return await executeDraftEmail(params);
        
      case 'save_note':
        return await executeSaveNote(params);
        
      case 'link_to_project':
        return await executeLinkToProject(params);
        
      case 'set_reminder':
        return await executeSetReminder(params, userId);
        
      case 'ask_clarification':
        return await executeAskClarification(params);

      case 'create_project':
        return await executeCreateProject(params);

      case 'add_to_notion':
        return await executeAddToNotion(params);

      case 'search_notion':
        return await executeSearchNotion(params);

      case 'read_tasks':
        return await executeReadTasks(params);

      case 'update_task':
        return await executeUpdateTask(params);

      case 'archive_item':
        return await executeArchiveItem(params);

      case 'update_task_status':
        return await executeUpdateTaskStatus(params);

      case 'execute_script':
        return await executeScript(params);

      default:
        console.warn(`[TOOL] Unknown tool: ${toolName}`);
        return { success: false, error: `Tool inconnu: ${toolName}` };
    }
  } catch (err) {
    console.error(`[TOOL] Error executing ${toolName}:`, err.message);
    return { success: false, error: err.message };
  }
}

// ==================== EXECUTION DES TOOLS ====================

/**
 * Génère automatiquement des tags depuis les signaux contextuels de la tâche.
 * Le LLM ne choisit pas les tags — ils sont déduits du titre, de la priorité et du projet.
 */
function autoTagsFromContext(params: { title: string; priority?: string; project?: string }): string[] {
  const tags = new Set<string>();
  const t = (params.title || '').toLowerCase();

  // Priorité → urgence
  if (params.priority === 'haute') tags.add('urgent');

  // Mots-clés du titre → domaine fonctionnel
  if (/commande[rz]?|achat|acheter|commander/.test(t))                    tags.add('achat');
  if (/livrai(son|er)|réception|réceptionner/.test(t))                    tags.add('livraison');
  if (/réunion|meeting|réunion|ordre du jour/.test(t))                    tags.add('réunion');
  if (/relancer?|relance|suivi|rappeler|rappel|confirmer/.test(t))        tags.add('suivi');
  if (/admin|administratif|contrat|document|dossier|formulaire/.test(t))  tags.add('admin');
  if (/\brh\b|congé|recrutement|embauche|contrat de travail/.test(t))     tags.add('RH');
  if (/haccp|température|hygiène|nettoyage|contrôle/.test(t))             tags.add('HACCP');
  if (/pomona|transgourmet|fournisseur|grossiste|prestataire/.test(t))    tags.add('fournisseur');

  return Array.from(tags);
}

async function executeCreateTask(params) {
  // Si Airtable configuré, créer vraiment
  if (CONFIG.airtableApiKey && CONFIG.airtableBaseId) {
    const result = await createTask({
      title: params.title,
      project: params.project,
      priority: params.priority,
      due_date: params.due_date,
      domain: params.domain || 'pro',
      tags: autoTagsFromContext(params)
    });
    return { success: true, ...result, service: 'airtable' };
  }
  
  // Sinon mock
  console.log(`[MOCK] create_task: ${params.title} (${params.domain})`);
  return { success: true, mock: true, title: params.title };
}

async function executeCreateEvent(params) {
  const startDate = resolveDate(`${params.date} ${params.time || '10:00'}`);
  const duration = params.duration_minutes || 30;
  const endDate = dayjs(startDate).add(duration, 'minute').toISOString();
  
  if (params.domain === 'pro') {
    // Outlook Calendar
    if (CONFIG.msGraphClientId) {
      const result = await createOutlookEvent({
        title: params.title,
        start: startDate,
        end: endDate,
        type: params.type,
        reminderMinutes: 15
      });
      return { success: true, ...result, calendar: 'outlook' };
    }
    console.log(`[MOCK] Outlook event: ${params.title}`);
    return { success: true, mock: true, calendar: 'outlook_mock' };
  } else {
    // Google Calendar
    if (CONFIG.googleRefreshToken) {
      const result = await createGoogleEvent({
        title: params.title,
        start: startDate,
        end: endDate,
        type: params.type,
        reminderMinutes: 15
      });
      return { success: true, ...result, calendar: 'google' };
    }
    console.log(`[MOCK] Google Calendar event: ${params.title}`);
    return { success: true, mock: true, calendar: 'google_mock' };
  }
}

async function executeDraftEmail(params) {
  let emailBody = params.body_instructions;
  
  // Si les instructions sont détaillées → appeler Sonnet pour rédaction
  if (params.body_instructions && params.body_instructions.length > 10) {
    try {
      const redactionResponse = await callLLM(
        `Rédige un mail professionnel court et cordial en français.
Destinataire : ${params.to}
Objet : ${params.subject}
Instructions : ${params.body_instructions}
Contexte : Nico gère une cuisine collective.
Retourne UNIQUEMENT le texte du mail, sans objet ni signature.`,
        '',
        {
          model: CONFIG.redactionModel,
          maxTokens: 512,
          tools: [],
          systemPrompt: 'Tu es un assistant de rédaction. Réponds uniquement avec le texte demandé.'
        }
      );
      
      const textBlock = redactionResponse.content.find(b => b.type === 'text');
      if (textBlock) {
        emailBody = textBlock.text;
      }
    } catch (err) {
      console.warn('[ROUTING] Sonnet call failed, using raw instructions:', err.message);
    }
  }
  
  if (params.domain === 'pro') {
    // Outlook
    if (CONFIG.msGraphClientId) {
      const result = await createOutlookDraft({
        to: params.to,
        subject: params.subject,
        body: emailBody,
        importance: params.urgency
      });
      return { success: true, ...result, service: 'outlook' };
    }
    console.log(`[MOCK] Outlook draft to ${params.to}: ${params.subject}`);
    return { success: true, mock: true, service: 'outlook_mock' };
  } else {
    // Gmail
    if (CONFIG.googleRefreshToken) {
      const result = await createGmailDraft({
        to: params.to,
        subject: params.subject,
        body: emailBody
      });
      return { success: true, ...result, service: 'gmail' };
    }
    console.log(`[MOCK] Gmail draft to ${params.to}: ${params.subject}`);
    return { success: true, mock: true, service: 'gmail_mock' };
  }
}

async function executeSaveNote(params) {
  const domain = params.domain || 'pro';

  // Notes perso → Notion (inbox par défaut, sauf si catégorie mappée)
  if (domain === 'perso') {
    const categoryToDb: Record<string, string> = {
      idee: 'idees',
      reflexion: 'journal',
      reference: 'inbox',
      projet: 'inbox'
    };
    const notionDb = (categoryToDb[params.category] || 'inbox') as any;
    return await executeAddToNotion({
      database: notionDb,
      title: params.content.substring(0, 100),
      content: params.content.length > 100 ? params.content : undefined
    });
  }

  // Notes pro → Airtable
  if (CONFIG.airtableApiKey && CONFIG.airtableBaseId) {
    const result = await createNote({
      content: params.content,
      category: params.category,
      domain,
      linked_project: params.linked_project
    });
    return { success: true, ...result, service: 'airtable' };
  }

  console.log(`[MOCK] save_note: ${params.content.substring(0, 50)}...`);
  return { success: true, mock: true };
}

async function executeLinkToProject(params) {
  // Sauvegarder comme note avec le lien
  if (CONFIG.airtableApiKey) {
    const result = await createNote({
      content: `Lien: ${params.item_description} → ${params.project_name} (${params.relationship || 'lié'})`,
      category: 'reference',
      domain: 'pro',
      linked_project: params.project_name
    });
    return { success: true, ...result, service: 'airtable' };
  }
  
  console.log(`[MOCK] link_to_project: ${params.item_description} → ${params.project_name}`);
  return { success: true, mock: true };
}

async function executeSetReminder(params, userId) {
  const triggerAt = resolveDate(params.when);
  
  addReminder({
    userId: userId,
    message: params.message,
    triggerAt: triggerAt,
    context: params.context || null,
    fragmentId: null
  });
  
  return { 
    success: true, 
    triggerAt,
    formatted: dayjs(triggerAt).format('DD/MM/YYYY HH:mm')
  };
}

async function executeAskClarification(params) {
  // Envoyer la question sur Telegram
  let text = `❓ ${params.question}`;
  if (params.options && params.options.length > 0) {
    text += '\n\nOptions :\n' + params.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
  }
  
  await sendTelegramMessage(text);
  
  return { success: true, sent: true };
}

// ==================== NOUVEAUX TOOLS ====================

/**
 * Crée un nouveau projet dans la base SQLite
 */
async function executeCreateProject(params) {
  try {
    const result = addProject({
      name: params.name,
      domain: params.domain || 'pro',
      description: params.description || '',
      keywords: JSON.stringify(params.keywords || [])
    });
    
    console.log(`[TOOL] create_project: ${params.name} (${params.domain})`);
    
    return { 
      success: true, 
      projectId: result.lastInsertRowid,
      name: params.name,
      domain: params.domain
    };
  } catch (err) {
    console.error('[TOOL] create_project failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Ajoute du contenu à Notion (via le connecteur)
 */
async function executeAddToNotion(params) {
  try {
    const result = await addToNotion({
      database: params.database,
      title: params.title,
      content: params.content,
      tags: params.tags,
      priority: params.priority
    });
    
    if (result.success) {
      return {
        success: true,
        id: result.id,
        url: result.url,
        database: params.database,
        mock: result.mock || false
      };
    } else {
      return { success: false, error: result.error };
    }
  } catch (err) {
    console.error('[TOOL] add_to_notion failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Cherche dans Notion (via le connecteur)
 */
async function executeSearchNotion(params) {
  try {
    const result = await searchNotion({
      query: params.query,
      database: params.database || 'all',
      limit: params.limit || 5
    });
    
    if (result.success) {
      return {
        success: true,
        query: params.query,
        results: result.results || [],
        count: (result.results || []).length,
        mock: result.mock || false
      };
    } else {
      return { success: false, error: result.error };
    }
  } catch (err) {
    console.error('[TOOL] search_notion failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Lit les tâches depuis Airtable (pro) et/ou Notion (perso)
 */
async function executeReadTasks(params: {
  domain: 'pro' | 'perso' | 'all';
  filter: 'pending' | 'overdue' | 'today' | 'project' | 'all';
  project?: string;
  limit?: number;
}) {
  const allTasks: any[] = [];

  if (params.domain === 'pro' || params.domain === 'all') {
    const proTasks = await getTasks({
      filter: params.filter === 'pending' ? 'pending' : params.filter as any,
      project: params.project,
      limit: params.limit || 15
    });
    allTasks.push(...proTasks.map(t => ({ ...t, source: 'airtable' })));
  }

  if (params.domain === 'perso' || params.domain === 'all') {
    const persoTasks = await getNotionTasks({
      filter: ['pending', 'project'].includes(params.filter) ? 'all' : params.filter as any,
      limit: params.limit || 15
    });
    allTasks.push(...persoTasks.map(t => ({ ...t, source: 'notion' })));
  }

  return { success: true, count: allTasks.length, tasks: allTasks };
}

/**
 * Met à jour une tâche Airtable ou Notion
 */
async function executeUpdateTask(params: {
  domain: 'pro' | 'perso';
  task_id?: string;
  title_search?: string;
  updates: { status?: string; priority?: string; due_date?: string; project?: string };
}) {
  let taskId = params.task_id;

  // Résolution par titre si pas d'ID
  if (!taskId && params.title_search) {
    if (params.domain === 'pro') {
      const found = await findTaskByTitle(params.title_search);
      if (found.length === 0) return { success: false, error: `Aucune tâche trouvée pour "${params.title_search}"` };
      if (found.length > 1) return { success: false, error: 'Plusieurs tâches correspondent', matches: found };
      taskId = found[0].id;
    }
  }

  if (!taskId) return { success: false, error: "ID ou titre requis pour identifier la tâche" };

  if (params.domain === 'pro') {
    const result = await updateAirtableTask(taskId, params.updates);
    return { success: true, service: 'airtable', ...result };
  } else {
    const result = await updateNotionPage(taskId, params.updates);
    return { success: true, service: 'notion', ...result };
  }
}

/**
 * Archive un enregistrement Airtable (coche la case Archivé)
 */
async function executeArchiveItem(params: { record_id: string; table: 'Todo' | 'Notes' }) {
  if (!CONFIG.airtableApiKey || !CONFIG.airtableBaseId) {
    return { success: false, error: 'Airtable non configuré' };
  }
  return await archiveRecord(params.table, params.record_id);
}

/**
 * Met à jour le statut d'une tâche Airtable
 */
async function executeUpdateTaskStatus(params: { record_id: string; statut: string }) {
  if (!CONFIG.airtableApiKey || !CONFIG.airtableBaseId) {
    return { success: false, error: 'Airtable non configuré' };
  }
  return await updateTaskStatus(params.record_id, params.statut);
}

/**
 * Exécute un script dans un sandbox Docker sécurisé
 */
async function executeScript(params: {
  language: 'python' | 'javascript';
  code: string;
  description: string;
  save_as?: string;
  timeout_seconds?: number;
}) {
  console.log(`[TOOL] execute_script: ${params.description} (${params.language})`);
  
  try {
    // Déterminer si Docker est disponible (vérif simple)
    let useDocker = true;
    try {
      const { execSync } = await import('child_process');
      execSync('docker ps', { stdio: 'ignore' });
    } catch {
      console.warn('[Sandbox] Docker non disponible, utilisation du fallback');
      useDocker = false;
    }

    // Exécuter le script
    const result = useDocker 
      ? await executeInSandbox({
          language: params.language,
          code: params.code,
          timeout: Math.min(params.timeout_seconds || 30, 120)
        })
      : await executeInSandboxFallback({
          language: params.language,
          code: params.code,
          timeout: Math.min(params.timeout_seconds || 30, 120)
        });

    // Sauvegarder si demandé et succès
    if (params.save_as && result.success) {
      try {
        saveScript({
          name: params.save_as,
          language: params.language,
          code: params.code,
          description: params.description
        });
        updateScriptStats(params.save_as);
        console.log(`[Sandbox] Script sauvegardé: ${params.save_as}`);
      } catch (saveErr) {
        console.warn('[Sandbox] Erreur sauvegarde script:', saveErr.message);
      }
    }

    return {
      success: result.success,
      output: result.output,
      error: result.error,
      description: params.description,
      saved_as: params.save_as || null,
      language: params.language
    };

  } catch (err) {
    console.error('[TOOL] execute_script failed:', err.message);
    return {
      success: false,
      error: `Sandbox error: ${err.message}`,
      description: params.description
    };
  }
}
