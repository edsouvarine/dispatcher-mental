import { callLLM } from './client.js';
import { CONFIG } from '../config/index.js';
import { addReminder } from '../db/reminders.js';
import { saveClarification } from '../db/clarifications.js';
import { getEmbedding } from '../connectors/ollama.js';
import { findSimilarFragments } from '../db/fragments.js';
import {
  createJournalTask,
  createMailDraft,
  createRdvDraft,
  getJournalTasks,
  updateJournalRecord,
  findTaskByTitle,
  searchContact,
  type JournalStatus,
  type JournalCategorie
} from '../connectors/airtable.js';
import { createGoogleEvent, getGoogleEvents } from '../connectors/google-calendar.js';
import { getOutlookEvents } from '../connectors/msgraph-calendar.js';
import { createGmailDraft, getGmailEmails, searchGmailEmails } from '../connectors/google-mail.js';
import { getOutlookEmails, searchOutlookEmails } from '../connectors/msgraph-mail.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { sendMailDraftForApproval, sendRdvForApproval } from '../telegram/inline-buttons.js';
import { resolveDate } from '../utils/dates.js';
import { addProject, getActiveProjects, getProjectByName, updateProjectNotionId } from '../db/projects.js';
import { addToNotion, searchNotion, getNotionTasks, updateNotionPage, createProjectPage, getProjectPage, appendToProjectPage, findPageByName } from '../connectors/notion.js';
import { executeInSandbox, executeInSandboxFallback } from '../sandbox/executor.js';
import { saveScript, updateScriptStats } from '../db/scripts.js';
import { listFiles, readFile, writeFile } from '../connectors/filesystem.js';
import dayjs from 'dayjs';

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
        return await executeAskClarification(params, userId);

      case 'create_project':
        return await executeCreateProject(params);

      case 'add_to_notion':
        return await executeAddToNotion(params);

      case 'search_notion':
        return await executeSearchNotion(params);

      case 'get_project_brief':
        return await executeGetProjectBrief(params);

      case 'update_project_page':
        return await executeUpdateProjectPage(params);

      case 'find_related':
        return await executeFindRelated(params);

      case 'read_tasks':
        return await executeReadTasks(params);

      case 'update_task':
        return await executeUpdateTask(params);

      case 'execute_script':
        return await executeScript(params);

      case 'read_emails':
        return await executeReadEmails(params);

      case 'search_emails':
        return await executeSearchEmails(params);

      case 'read_calendar':
        return await executeReadCalendar(params);

      // ===== TOOLS COWORK (Filesystem) =====
      case 'list_files':
        return await executeListFiles(params);

      case 'read_file':
        return await executeReadFile(params);

      case 'write_file':
        return await executeWriteFile(params);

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
 * Résout le statut Journal depuis la priorité passée par le LLM.
 */
function resolveStatus(priorite?: string): JournalStatus {
  if (priorite === 'top')        return 'Top 1';
  if (priorite === 'prioritaire') return 'PRIORITAIRE';
  return '0 A faire';
}

/**
 * Cherche un contact dans le Carnet d'adresses et retourne son ID si trouvé.
 */
async function resolveContactId(contactName?: string): Promise<string | undefined> {
  if (!contactName) return undefined;
  const contacts = await searchContact(contactName);
  if (contacts.length > 0) {
    console.log(`[TOOL] Contact trouvé: ${contacts[0].nom} (${contacts[0].id})`);
    return contacts[0].id;
  }
  console.warn(`[TOOL] Contact non trouvé: ${contactName}`);
  return undefined;
}

async function executeCreateTask(params: any) {
  if (!CONFIG.airtableApiKey || !CONFIG.airtableBaseId) {
    console.log(`[MOCK] create_task: ${params.titre}`);
    return { success: true, mock: true, titre: params.titre };
  }

  const contactId = await resolveContactId(params.contact_name);

  const result = await createJournalTask({
    titre:      params.titre,
    status:     resolveStatus(params.priorite),
    categorie:  params.categorie as JournalCategorie | undefined,
    deadline:   params.deadline,
    contenu:    params.contenu,
    contactIds: contactId ? [contactId] : undefined,
    perso:      params.perso === true
  });

  return { success: true, ...result, service: 'airtable_journal' };
}

async function executeCreateEvent(params: any) {
  const rdvStart = params.rdv_start || resolveDate(`${params.date} ${params.time || '10:00'}`);
  const rdvEnd   = params.rdv_end   || dayjs(rdvStart).add(60, 'minute').toISOString();

  if (params.domain === 'pro') {
    // PRO → Airtable Journal (draft) + confirmation Telegram → Outlook via automation
    const contactId = await resolveContactId(params.contact_name);

    const draft = await createRdvDraft({
      titre:      params.titre,
      rdvStart,
      rdvEnd,
      contenu:    params.contenu,
      contactIds: contactId ? [contactId] : undefined
    });

    // Proposer sur Telegram avec boutons de confirmation
    await sendRdvForApproval({
      recordId:    draft.id,
      titre:       draft.titre,
      rdvStart:    draft.rdvStart,
      rdvEnd:      draft.rdvEnd,
      contactName: params.contact_name
    });

    // Arrêter la boucle — l'utilisateur doit confirmer
    return {
      success:   true,
      draft:     true,
      stop_loop: true,
      id:        draft.id,
      message:   `RDV proposé sur Telegram pour validation (Airtable + Outlook)`
    };
  } else {
    // PERSO → Google Calendar directement
    if (CONFIG.googleRefreshToken) {
      const result = await createGoogleEvent({
        title: params.titre,
        start: rdvStart,
        end:   rdvEnd,
        type:  'rdv',
        reminderMinutes: 15
      });
      return { success: true, ...result, calendar: 'google' };
    }
    console.log(`[MOCK] Google Calendar: ${params.titre}`);
    return { success: true, mock: true, calendar: 'google_mock' };
  }
}

async function executeDraftEmail(params: any) {
  // Chercher le contact destinataire dans le Carnet d'adresses
  const contactId = await resolveContactId(params.contact_name);

  // Créer le brouillon dans Airtable (sans Envoi → pas d'envoi automatique)
  const draft = await createMailDraft({
    sujet:     params.sujet,
    contenu:   params.contenu,
    contactId
  });

  // Envoyer sur Telegram pour validation avec boutons
  await sendMailDraftForApproval({
    recordId:    draft.id,
    sujet:       draft.sujet,
    contenu:     draft.contenu,
    contactName: params.contact_name
  });

  // Arrêter la boucle — l'utilisateur doit valider avant l'envoi
  return {
    success:   true,
    draft:     true,
    stop_loop: true,
    id:        draft.id,
    message:   `Brouillon créé et soumis à validation sur Telegram`
  };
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

  // Notes pro → Notion inbox
  return await executeAddToNotion({
    database: 'inbox',
    title: params.content.substring(0, 100),
    content: params.content.length > 100 ? params.content : undefined,
    tags: params.linked_project ? [params.linked_project] : undefined
  });
}

async function executeLinkToProject(params) {
  // Lien enregistré dans Notion inbox
  return await executeAddToNotion({
    database: 'inbox',
    title: `Lien: ${params.item_description} → ${params.project_name}`,
    content: params.relationship ? `Relation: ${params.relationship}` : undefined,
    tags: [params.project_name]
  });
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

async function executeAskClarification(params, userId: string) {
  // Envoyer la question sur Telegram
  let text = `❓ ${params.question}`;
  if (params.options && params.options.length > 0) {
    text += '\n\nOptions :\n' + params.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
  }

  await sendTelegramMessage(text);

  // Sauvegarder la clarification en attente → le prochain message de l'utilisateur sera son answer
  saveClarification({
    userId,
    question: params.question,
    options: params.options || undefined,
  });

  // Signaler à la boucle agentic qu'elle doit s'arrêter immédiatement
  return { success: true, sent: true, stop_loop: true };
}

// ==================== NOUVEAUX TOOLS ====================

/**
 * Crée un nouveau projet dans SQLite + une page dédiée dans Notion
 */
async function executeCreateProject(params) {
  try {
    // 1. Créer la page Notion si l'API est configurée
    let notionPageId: string | null = null;
    let notionUrl: string | null = null;

    if (CONFIG.notionApiKey) {
      const notionResult = await createProjectPage({
        name: params.name,
        domain: params.domain || 'pro',
        description: params.description,
        keywords: params.keywords
      });
      if (notionResult.success) {
        notionPageId = notionResult.id || null;
        notionUrl = notionResult.url || null;
        console.log(`[TOOL] create_project: Notion page created → ${notionUrl}`);
      } else {
        console.warn(`[TOOL] create_project: Notion page creation failed — ${notionResult.error}`);
      }
    }

    // 2. Créer le projet dans SQLite
    const projectId = addProject({
      name: params.name,
      domain: params.domain || 'pro',
      description: params.description || '',
      keywords: params.keywords || [],
      notionPageId
    });

    console.log(`[TOOL] create_project: ${params.name} (${params.domain}) → SQLite #${projectId}`);

    return {
      success: true,
      projectId,
      name: params.name,
      domain: params.domain,
      notionPageId,
      notionUrl
    };
  } catch (err: any) {
    console.error('[TOOL] create_project failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Lit le brief d'un projet depuis sa page Notion
 * Cherche d'abord en SQLite (notion_page_id), puis par nom dans Notion
 */
async function executeGetProjectBrief(params: { project_name: string }) {
  if (!CONFIG.notionApiKey) {
    return { success: false, error: 'Notion non configuré' };
  }

  try {
    let pageId: string | null = null;
    let pageTitle = params.project_name;

    // 1. Chercher en SQLite
    const project = getProjectByName(params.project_name);
    if (project?.notion_page_id) {
      pageId = project.notion_page_id;
      pageTitle = project.name;
    }

    // 2. Sinon chercher dans Notion par nom
    if (!pageId) {
      const found = await findPageByName(params.project_name);
      if (found) {
        pageId = found.id;
        pageTitle = found.title;
        // Sauvegarder le lien en SQLite si le projet existe
        if (project) {
          updateProjectNotionId(project.name, found.id);
          console.log(`[TOOL] get_project_brief: linked "${project.name}" → Notion ${found.id}`);
        }
      }
    }

    if (!pageId) {
      return {
        success: false,
        error: `Aucune page Notion trouvée pour le projet "${params.project_name}"`
      };
    }

    // 3. Lire la page
    const page = await getProjectPage(pageId);
    if (!page.success) {
      return { success: false, error: page.error };
    }

    return {
      success: true,
      project: pageTitle,
      content: page.content || '(page vide)',
      url: page.url,
      pageId
    };
  } catch (err: any) {
    console.error('[TOOL] get_project_brief failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Recherche sémantique dans les fragments passés
 */
async function executeFindRelated(params: { query: string; limit?: number }) {
  try {
    const embedding = await getEmbedding(params.query);
    if (!embedding) {
      return {
        success: false,
        error: 'Ollama non disponible — mémoire sémantique désactivée',
        results: []
      };
    }

    const limit = Math.min(params.limit || 3, 5);
    const results = findSimilarFragments(embedding, limit);

    return {
      success: true,
      query: params.query,
      count: results.length,
      results: results.map(r => ({
        id: r.id,
        text: r.message_text.substring(0, 200),
        similarity: Math.round(r.similarity * 100) / 100,
        date: r.created_at,
        project: r.linked_project
      }))
    };
  } catch (err: any) {
    return { success: false, error: err.message, results: [] };
  }
}

/**
 * Ajoute une note/action dans la page Notion d'un projet
 */
async function executeUpdateProjectPage(params: {
  project_name: string;
  content: string;
  type?: 'note' | 'action' | 'info';
}) {
  if (!CONFIG.notionApiKey) {
    return { success: false, error: 'Notion non configuré' };
  }

  try {
    let pageId: string | null = null;

    // Chercher d'abord en SQLite
    const project = getProjectByName(params.project_name);
    if (project?.notion_page_id) {
      pageId = project.notion_page_id;
    }

    // Sinon chercher dans Notion par nom
    if (!pageId) {
      const found = await findPageByName(params.project_name);
      if (found) {
        pageId = found.id;
        if (project) updateProjectNotionId(project.name, found.id);
      }
    }

    if (!pageId) {
      return {
        success: false,
        error: `Aucune page Notion trouvée pour "${params.project_name}"`
      };
    }

    const result = await appendToProjectPage(pageId, params.content, params.type || 'note');
    return {
      success: result.success,
      project: params.project_name,
      appended: params.content,
      type: params.type || 'note',
      error: result.error
    };
  } catch (err: any) {
    console.error('[TOOL] update_project_page failed:', err.message);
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
 * Lit les tâches depuis le Journal Airtable (pro).
 */
async function executeReadTasks(params: {
  filter: 'pending' | 'overdue' | 'today' | 'categorie' | 'all';
  categorie?: string;
  limit?: number;
}) {
  const tasks = await getJournalTasks({
    filter:    params.filter,
    categorie: params.categorie,
    limit:     params.limit || 15
  });
  return { success: true, count: tasks.length, tasks, source: 'airtable_journal' };
}

/**
 * Met à jour une tâche du Journal Airtable.
 */
async function executeUpdateTask(params: {
  task_id?:      string;
  title_search?: string;
  updates: {
    status?:    string;
    categorie?: string;
    deadline?:  string;
    contenu?:   string;
    realise?:   boolean;
  };
}) {
  let taskId = params.task_id;

  if (!taskId && params.title_search) {
    const found = await findTaskByTitle(params.title_search);
    if (found.length === 0) return { success: false, error: `Aucune tâche trouvée pour "${params.title_search}"` };
    if (found.length > 1)  return { success: false, error: 'Plusieurs tâches correspondent', matches: found };
    taskId = found[0].id;
  }

  if (!taskId) return { success: false, error: 'ID ou titre requis pour identifier la tâche' };

  const result = await updateJournalRecord(taskId, {
    status:    params.updates.status    as JournalStatus | undefined,
    categorie: params.updates.categorie as JournalCategorie | undefined,
    deadline:  params.updates.deadline,
    contenu:   params.updates.contenu,
    realise:   params.updates.realise
  });

  return { success: true, service: 'airtable_journal', ...result };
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

/**
 * Lit les emails depuis Outlook (pro) ou Gmail (perso)
 */
async function executeReadEmails(params: {
  domain: 'pro' | 'perso';
  filter: 'unread' | 'recent' | 'flagged' | 'from_contact';
  from?: string;
  limit?: number;
}) {
  try {
    if (params.domain === 'pro') {
      if (!CONFIG.msGraphClientId) {
        return { success: false, error: 'Outlook non configuré', mock: true, emails: [] };
      }
      const emails = await getOutlookEmails({
        filter: params.filter,
        from: params.from,
        limit: params.limit || 10
      });
      return { success: true, service: 'outlook', count: emails.length, emails };
    } else {
      if (!CONFIG.googleRefreshToken) {
        return { success: false, error: 'Gmail non configuré', mock: true, emails: [] };
      }
      const emails = await getGmailEmails({
        filter: params.filter,
        from: params.from,
        limit: params.limit || 10
      });
      return { success: true, service: 'gmail', count: emails.length, emails };
    }
  } catch (err: any) {
    console.error(`[TOOL] read_emails failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Cherche des emails par mots-clés
 */
async function executeSearchEmails(params: {
  domain: 'pro' | 'perso';
  query: string;
  limit?: number;
}) {
  try {
    if (params.domain === 'pro') {
      if (!CONFIG.msGraphClientId) {
        return { success: false, error: 'Outlook non configuré', mock: true, results: [] };
      }
      const results = await searchOutlookEmails({
        query: params.query,
        limit: params.limit || 5
      });
      return { success: true, service: 'outlook', count: results.length, results };
    } else {
      if (!CONFIG.googleRefreshToken) {
        return { success: false, error: 'Gmail non configuré', mock: true, results: [] };
      }
      const results = await searchGmailEmails({
        query: params.query,
        limit: params.limit || 5
      });
      return { success: true, service: 'gmail', count: results.length, results };
    }
  } catch (err: any) {
    console.error(`[TOOL] search_emails failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Lit le calendrier depuis Outlook (pro) et/ou Google Calendar (perso)
 */
async function executeReadCalendar(params: {
  domain: 'pro' | 'perso' | 'all';
  range: 'today' | 'tomorrow' | 'week' | 'custom';
  start_date?: string;
  end_date?: string;
}) {
  try {
    // Résoudre la plage temporelle
    let startDate: string, endDate: string;
    const today = dayjs().startOf('day');

    switch (params.range) {
      case 'today':
        startDate = today.toISOString();
        endDate = today.endOf('day').toISOString();
        break;
      case 'tomorrow':
        startDate = today.add(1, 'day').toISOString();
        endDate = today.add(1, 'day').endOf('day').toISOString();
        break;
      case 'week':
        startDate = today.toISOString();
        endDate = today.add(7, 'day').endOf('day').toISOString();
        break;
      case 'custom':
        startDate = params.start_date ? dayjs(params.start_date).toISOString() : today.toISOString();
        endDate = params.end_date ? dayjs(params.end_date).endOf('day').toISOString() : today.add(1, 'day').endOf('day').toISOString();
        break;
      default:
        startDate = today.toISOString();
        endDate = today.endOf('day').toISOString();
    }

    const allEvents: any[] = [];

    if (params.domain === 'pro' || params.domain === 'all') {
      try {
        if (CONFIG.msGraphClientId) {
          const outlookEvents = await getOutlookEvents({ startDate, endDate });
          allEvents.push(...outlookEvents);
        }
      } catch (err: any) {
        console.error('[CALENDAR] Outlook read error:', err.message);
      }
    }

    if (params.domain === 'perso' || params.domain === 'all') {
      try {
        if (CONFIG.googleRefreshToken) {
          const googleEvents = await getGoogleEvents({ startDate, endDate });
          allEvents.push(...googleEvents);
        }
      } catch (err: any) {
        console.error('[CALENDAR] Google read error:', err.message);
      }
    }

    // Trier par date de début
    allEvents.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    return {
      success: true,
      count: allEvents.length,
      range: { start: startDate, end: endDate },
      events: allEvents
    };
  } catch (err: any) {
    console.error(`[TOOL] read_calendar failed:`, err.message);
    return { success: false, error: err.message };
  }
}

// ==================== TOOLS COWORK (Filesystem) ====================

/**
 * Liste les fichiers dans un répertoire autorisé
 */
async function executeListFiles(params: { path: string }) {
  try {
    const files = await listFiles(params.path);
    return {
      success: true,
      path: params.path,
      count: files.length,
      files
    };
  } catch (err: any) {
    console.error(`[TOOL] list_files failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Lit le contenu d'un fichier
 */
async function executeReadFile(params: { path: string }) {
  try {
    const result = await readFile(params.path);
    return {
      success: true,
      path: params.path,
      ...result
    };
  } catch (err: any) {
    console.error(`[TOOL] read_file failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Écrit du contenu dans un fichier
 */
async function executeWriteFile(params: { 
  path: string; 
  content: string; 
  mode?: 'overwrite' | 'append' 
}) {
  try {
    const result = await writeFile(params.path, params.content, params.mode || 'overwrite');
    return {
      success: true,
      path: result.path,
      size: result.size,
      mode: params.mode || 'overwrite'
    };
  } catch (err: any) {
    console.error(`[TOOL] write_file failed:`, err.message);
    return { success: false, error: err.message };
  }
}
