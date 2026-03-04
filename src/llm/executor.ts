import { callLLM } from './client.js';
import { CONFIG } from '../config/index.js';
import { addReminder } from '../db/reminders.js';
import { saveClarification } from '../db/clarifications.js';
import { getEmbedding } from '../connectors/ollama.js';
import { findSimilarFragments } from '../db/fragments.js';
import { createGoogleEvent, getGoogleEvents } from '../connectors/google-calendar.js';
import { createGmailDraft, getGmailEmails, searchGmailEmails } from '../connectors/google-mail.js';
import { sendTelegramMessage, sendSandboxMessage } from '../telegram/sender.js';
import { sendGmailDraftForApproval, sendTodoTwaButton, sendSandboxResultWithProjectButtons } from '../telegram/inline-buttons.js';
import { createTwaToken } from '../db/twa-tokens.js';
import { createTodo, readTodos, updateTodo, findTodoByTitle } from '../connectors/notion.js';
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

      case 'check_sandbox_requirements':
        return await executeCheckSandboxRequirements(params);

      case 'fill_pdf_form':
        return await executeFillPdfForm(params);

      case 'list_scripts':
        return await executeListScripts();

      case 'run_script':
        return await executeRunScript(params);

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

      case 'mcp_search_web':
        return await executeWebSearch(params);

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
 * Résout le statut Notion Todo depuis la priorité passée par le LLM.
 */
function resolveTodoStatus(priorite?: string): string {
  if (priorite === 'top')         return 'Top 1';
  if (priorite === 'prioritaire') return 'Prioritaire';
  return 'À faire';
}

async function executeCreateTask(params: any) {
  const result = await createTodo({
    titre:     params.titre,
    statut:    resolveTodoStatus(params.priorite),
    echeance:  params.deadline,
    contenu:   params.contenu,
    categorie: params.categorie
  });
  return { success: result.success, id: result.id, url: result.url, mock: result.mock, error: result.error, service: 'notion_todo' };
}

async function executeCreateEvent(params: any) {
  const rdvStart = params.rdv_start || resolveDate(`${params.date} ${params.time || '10:00'}`);
  const rdvEnd   = params.rdv_end   || dayjs(rdvStart).add(60, 'minute').toISOString();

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

async function executeDraftEmail(params: any) {
  if (!CONFIG.googleRefreshToken) {
    console.log(`[MOCK] draft_email: ${params.sujet}`);
    return { success: true, mock: true, message: 'Brouillon simulé (Gmail non configuré)' };
  }

  try {
    // Créer un token TWA (30 min) pour permettre l'édition avant envoi
    const tokenId = createTwaToken({
      sujet:        params.sujet,
      contenu:      params.contenu,
      destinataire: params.destinataire || undefined,
    });

    const twaUrl = `https://nicolascarlatine.duckdns.org/dispatcher/twa/draft?token=${tokenId}`;

    await sendGmailDraftForApproval({
      tokenId,
      sujet:        params.sujet,
      contenu:      params.contenu,
      destinataire: params.destinataire || undefined,
      twaUrl,
    });

    return { success: true, tokenId, message: 'Brouillon soumis à validation Telegram' };
  } catch (err: any) {
    console.error('[TOOL] draft_email error:', err.message);
    return { success: false, error: err.message };
  }
}

async function executeSaveNote(params) {
  const categoryToDb: Record<string, string> = {
    idee:      'idees',
    reflexion: 'inbox',
    reference: 'inbox',
    projet:    'inbox'
  };
  const notionDb = (categoryToDb[params.category] || 'inbox') as any;
  return await executeAddToNotion({
    database: notionDb,
    title:    params.content.substring(0, 100),
    content:  params.content.length > 100 ? params.content : undefined,
    tags:     params.linked_project ? [params.linked_project] : undefined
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
 * Lit les tâches depuis la Todo Notion.
 */
async function executeReadTasks(params: {
  filter: 'pending' | 'overdue' | 'today' | 'all';
  limit?: number;
}) {
  const tasks = await readTodos({
    filter: params.filter,
    limit:  params.limit || CONFIG.contextMaxTasksRead
  });
  const slim = tasks.map(t => ({
    id: t.id,
    titre: t.titre,
    statut: t.statut,
    echeance: t.echeance,
    categorie: t.categorie,
    url: t.url || null,
    contenu: t.contenu ? t.contenu.substring(0, CONFIG.contextMaxTaskContenu) : null,
  }));

  // Envoyer automatiquement le bouton TWA pour cocher les tâches
  const actionable = tasks.filter(t => t.statut !== 'Archivé');
  if (actionable.length > 0) {
    sendTodoTwaButton(actionable).catch(() => {});
  }

  return { success: true, count: tasks.length, tasks: slim, source: 'notion_todo' };
}

/**
 * Met à jour une tâche dans la Todo Notion.
 */
async function executeUpdateTask(params: {
  task_id?:      string;
  title_search?: string;
  updates: {
    status?:    string;
    deadline?:  string;
    contenu?:   string;
    categorie?: string;
  };
}) {
  let taskId = params.task_id;

  if (!taskId && params.title_search) {
    const found = await findTodoByTitle(params.title_search);
    if (found.length === 0) return { success: false, error: `Aucune tâche trouvée pour "${params.title_search}"` };
    if (found.length > 1)  return { success: false, error: 'Plusieurs tâches correspondent', matches: found.map(t => ({ id: t.id, titre: t.titre })) };
    taskId = found[0].id;
  }

  if (!taskId) return { success: false, error: 'ID ou titre requis pour identifier la tâche' };

  const result = await updateTodo(taskId, {
    statut:    params.updates.status,
    echeance:  params.updates.deadline,
    contenu:   params.updates.contenu,
    categorie: params.updates.categorie
  });

  return { success: result.success, service: 'notion_todo', id: result.id, url: result.url, error: result.error };
}

/**
 * Exécute un script dans un sandbox Docker sécurisé.
 * Si background=true, lance en arrière-plan et envoie le résultat dans le groupe sandbox.
 */
/**
 * Appel LLM one-shot pour corriger du code sandbox après une erreur.
 * Retourne le code corrigé (extrait du bloc ```), ou null si impossible.
 */
async function debugSandboxCode(
  code: string,
  error: string,
  language: string,
  description: string
): Promise<string | null> {
  try {
    const prompt = `Tu es un expert en debug de code. Un script ${language} a échoué avec cette erreur :

\`\`\`
${error.substring(0, 2000)}
\`\`\`

Voici le code original :
\`\`\`${language}
${code.substring(0, 4000)}
\`\`\`

Objectif du script : ${description}

Corrige le code pour résoudre l'erreur. Retourne UNIQUEMENT le code corrigé dans un bloc \`\`\`${language} ... \`\`\`, sans explication.`;

    const response = await fetch(`${CONFIG.kimiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CONFIG.kimiApiKey}`
      },
      body: JSON.stringify({
        model: CONFIG.dispatcherModel,
        temperature: 1,
        max_tokens: 8192,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!response.ok) return null;
    const data = await response.json() as any;
    const text = data.choices?.[0]?.message?.content || '';

    // Extraire le code du bloc ```
    const match = text.match(/```(?:\w+)?\n([\s\S]+?)```/);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

async function executeScript(params: {
  language: 'python' | 'javascript';
  code: string;
  description: string;
  save_as?: string;
  timeout_seconds?: number;
  background?: boolean;
}) {
  console.log(`[TOOL] execute_script: ${params.description} (${params.language})${params.background ? ' [background]' : ''}`);

  // Déterminer si Docker est disponible (vérif simple)
  let useDocker = true;
  try {
    const { execSync } = await import('child_process');
    execSync('docker ps', { stdio: 'ignore' });
  } catch {
    console.warn('[Sandbox] Docker non disponible, utilisation du fallback');
    useDocker = false;
  }

  const runCode = (code: string) => useDocker
    ? executeInSandbox({
        language: params.language,
        code,
        timeout: Math.min(params.timeout_seconds || 60, 120)
      })
    : executeInSandboxFallback({
        language: params.language,
        code,
        timeout: Math.min(params.timeout_seconds || 60, 120)
      });

  /**
   * Exécute le code avec auto-debug loop (max 3 tentatives).
   * Retourne le résultat final et le code éventuellement corrigé.
   */
  const runWithDebug = async (initialCode: string) => {
    let code = initialCode;
    const MAX_ATTEMPTS = 3;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const result = await runCode(code);

      if (result.success) {
        return { result, code, attempts: attempt };
      }

      if (attempt < MAX_ATTEMPTS) {
        console.log(`[Sandbox] Tentative ${attempt} échouée — debug LLM en cours...`);
        const fixed = await debugSandboxCode(code, result.error || result.output || '', params.language, params.description);
        if (!fixed) {
          console.log('[Sandbox] Debug LLM : aucune correction trouvée, abandon.');
          return { result, code, attempts: attempt };
        }
        console.log(`[Sandbox] Code corrigé par LLM — tentative ${attempt + 1}...`);
        code = fixed;
      } else {
        return { result, code, attempts: attempt };
      }
    }
    // unreachable
    return { result: await runCode(code), code, attempts: MAX_ATTEMPTS };
  };

  const maybeSave = async (code: string, success: boolean) => {
    if (params.save_as && success) {
      try {
        saveScript({ name: params.save_as, language: params.language, code, description: params.description });
        updateScriptStats(params.save_as);
        console.log(`[Sandbox] Script sauvegardé: ${params.save_as}`);
      } catch (e: any) {
        console.warn('[Sandbox] Erreur sauvegarde script:', e.message);
      }
    }
  };

  // ── Mode arrière-plan ────────────────────────────────────────────────────────
  if (params.background) {
    const jobId = Math.random().toString(36).substring(2, 8).toUpperCase();
    sendSandboxMessage(`⚙️ *Mission sandbox lancée* \`${jobId}\`\n_${params.description}_`).catch(() => {});

    const bg = async () => {
      const { result, code, attempts } = await runWithDebug(params.code);
      await maybeSave(code, result.success);
      const attemptsNote = attempts > 1 ? ` _(corrigé en ${attempts} tentatives)_` : '';
      if (result.success) {
        const out = result.output || '(pas de sortie)';
        const projects = getActiveProjects() as any[];
        if (projects.length > 0) {
          await sendSandboxResultWithProjectButtons(jobId, params.description + attemptsNote, out, projects);
        } else {
          const preview = out.substring(0, 3500);
          await sendSandboxMessage(`✅ *Mission terminée* \`${jobId}\`${attemptsNote}\n_${params.description}_\n\n\`\`\`\n${preview}\n\`\`\``);
        }
      } else {
        await sendSandboxMessage(`❌ *Mission échouée* \`${jobId}\` (après ${attempts} tentatives)\n_${params.description}_\n\n${result.error || 'Erreur inconnue'}`);
      }
    };

    bg().catch(err => sendSandboxMessage(`❌ *Erreur sandbox* \`${jobId}\`: ${err.message}`).catch(() => {}));

    return {
      success: true,
      async: true,
      jobId,
      message: `Mission lancée en arrière-plan (ID: ${jobId}). Résultat dans le groupe sandbox.`
    };
  }

  // ── Mode synchrone ───────────────────────────────────────────────────────────
  try {
    const { result, code, attempts } = await runWithDebug(params.code);
    await maybeSave(code, result.success);
    return {
      success: result.success,
      output: result.output,
      error: result.error,
      description: params.description,
      attempts,
      saved_as: params.save_as || null,
      language: params.language
    };
  } catch (err: any) {
    console.error('[TOOL] execute_script failed:', err.message);
    return { success: false, error: `Sandbox error: ${err.message}`, description: params.description };
  }
}

/**
 * Vérifie les prérequis d'une mission sandbox avant de la lancer.
 * Si des éléments manquent, envoie un message Telegram à l'utilisateur.
 */
async function executeCheckSandboxRequirements(params: {
  mission: string;
  required_packages?: string[];
  required_data?: string[];
  required_secrets?: string[];
}) {
  const AVAILABLE_PACKAGES = new Set([
    // Python stdlib
    'json', 'os', 'sys', 're', 'math', 'csv', 'datetime', 'pathlib', 'urllib',
    'sqlite3', 'collections', 'itertools', 'functools', 'hashlib', 'base64',
    // Installés dans python.Dockerfile
    'requests', 'pandas', 'python-dateutil', 'dateutil', 'pypdf', 'reportlab', 'pdfrw',
    // Installés dans python-playwright.Dockerfile (en plus)
    'playwright', 'beautifulsoup4', 'bs4', 'lxml',
    // Node stdlib (pour javascript)
    'fs', 'path', 'https', 'http', 'url', 'crypto', 'buffer',
  ]);

  const AVAILABLE_DATA = new Set([
    'airtable', 'sqlite', 'sqlite3',
    'notion', 'notion_todo', 'notion_inbox', 'notion_idees', 'notion_objectifs',
    'notion_lectures', 'notion_objectifs', 'notion_courses', 'notion_sante',
  ]);

  const missing: string[] = [];
  const available: string[] = [];

  // Packages
  for (const pkg of (params.required_packages || [])) {
    const key = pkg.toLowerCase().replace(/-/g, '');
    const found = AVAILABLE_PACKAGES.has(pkg.toLowerCase()) || AVAILABLE_PACKAGES.has(key);
    if (found) available.push(`📦 ${pkg}`);
    else missing.push(`📦 Package Python manquant : \`${pkg}\``);
  }

  // Sources de données
  for (const data of (params.required_data || [])) {
    if (AVAILABLE_DATA.has(data.toLowerCase())) available.push(`🗄 ${data}`);
    else missing.push(`🗄 Source de données non disponible : \`${data}\``);
  }

  // Secrets / variables d'environnement
  for (const secret of (params.required_secrets || [])) {
    if (process.env[secret]) available.push(`🔑 ${secret}`);
    else missing.push(`🔑 Variable d'environnement manquante : \`${secret}\``);
  }

  if (missing.length > 0) {
    const msg = `🔧 *Mission sandbox — éléments manquants*\n\n*Mission :* ${params.mission}\n\n*Il me manque :*\n${missing.join('\n')}\n\nPeux-tu me fournir ces éléments pour que je puisse continuer ?`;
    await sendTelegramMessage(msg);
    console.log(`[Sandbox] Pre-flight check failed: ${missing.join(', ')}`);
    return { ready: false, missing, available, message: 'Éléments manquants — demande envoyée sur Telegram.' };
  }

  console.log(`[Sandbox] Pre-flight check OK: ${available.join(', ')}`);
  return { ready: true, available, missing: [], message: 'Tous les outils sont disponibles. Mission prête à lancer.' };
}

/**
 * Lit les emails depuis Gmail
 */
async function executeReadEmails(params: {
  filter: 'unread' | 'recent' | 'flagged' | 'from_contact';
  from?: string;
  limit?: number;
}) {
  try {
    if (!CONFIG.googleRefreshToken) {
      return { success: false, error: 'Gmail non configuré', mock: true, emails: [] };
    }
    const emails = await getGmailEmails({
      filter: params.filter,
      from:   params.from,
      limit:  params.limit || 10
    });
    return { success: true, service: 'gmail', count: emails.length, emails };
  } catch (err: any) {
    console.error(`[TOOL] read_emails failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Cherche des emails dans Gmail par mots-clés
 */
async function executeSearchEmails(params: {
  query: string;
  limit?: number;
}) {
  try {
    if (!CONFIG.googleRefreshToken) {
      return { success: false, error: 'Gmail non configuré', mock: true, results: [] };
    }
    const results = await searchGmailEmails({
      query: params.query,
      limit: params.limit || 5
    });
    return { success: true, service: 'gmail', count: results.length, results };
  } catch (err: any) {
    console.error(`[TOOL] search_emails failed:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Lit le calendrier depuis Google Calendar
 */
async function executeReadCalendar(params: {
  range: 'today' | 'tomorrow' | 'week' | 'custom';
  start_date?: string;
  end_date?: string;
}) {
  try {
    let startDate: string, endDate: string;
    const today = dayjs().startOf('day');

    switch (params.range) {
      case 'today':
        startDate = today.toISOString();
        endDate   = today.endOf('day').toISOString();
        break;
      case 'tomorrow':
        startDate = today.add(1, 'day').toISOString();
        endDate   = today.add(1, 'day').endOf('day').toISOString();
        break;
      case 'week':
        startDate = today.toISOString();
        endDate   = today.add(7, 'day').endOf('day').toISOString();
        break;
      case 'custom':
        startDate = params.start_date ? dayjs(params.start_date).toISOString() : today.toISOString();
        endDate   = params.end_date   ? dayjs(params.end_date).endOf('day').toISOString() : today.add(1, 'day').endOf('day').toISOString();
        break;
      default:
        startDate = today.toISOString();
        endDate   = today.endOf('day').toISOString();
    }

    if (!CONFIG.googleRefreshToken) {
      return { success: false, error: 'Google Calendar non configuré', events: [] };
    }

    const events = await getGoogleEvents({ startDate, endDate });
    events.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    return {
      success: true,
      count: events.length,
      range: { start: startDate, end: endDate },
      events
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

/**
 * Remplit un formulaire PDF avec des données Notion
 */
async function executeFillPdfForm(params: {
  pdf_notion_block_id: string;
  data_notion_page_id: string;
  output_path: string;
  context?: string;
}) {
  const script = `
import fitz
import os
import json
import urllib.request

NOTION_API_KEY = os.environ.get("NOTION_API_KEY")
HEADERS = {"Authorization": f"Bearer {NOTION_API_KEY}", "Notion-Version": "2022-06-01"}

def notion_get(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

def get_page_text(page_id):
    blocks = notion_get(f"https://api.notion.com/v1/blocks/{page_id}/children?page_size=100")
    lines = []
    for b in blocks.get("results", []):
        bt = b.get("type","")
        rich = b.get(bt,{}).get("rich_text",[])
        text = "".join(r.get("plain_text","") for r in rich)
        if text.strip():
            lines.append(text.strip())
    return "\\n".join(lines)

def download_block_file(block_id, dest_path):
    block = notion_get(f"https://api.notion.com/v1/blocks/{block_id}")
    bt = block.get("type","")
    file_obj = block.get(bt, {})
    url = file_obj.get("url") or file_obj.get("file",{}).get("url") or file_obj.get("external",{}).get("url")
    if not url:
        raise ValueError(f"Pas d'URL dans le block {block_id}")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req) as r:
        with open(dest_path, "wb") as f:
            f.write(r.read())

# 1. Télécharger le PDF
pdf_src = "/tmp/pdf_form_src.pdf"
download_block_file("${params.pdf_notion_block_id}", pdf_src)
print(f"✅ PDF téléchargé : {os.path.getsize(pdf_src)} octets")

# 2. Lire les données Notion
data_text = get_page_text("${params.data_notion_page_id}")
print(f"✅ Données Notion lues : {len(data_text)} caractères")

# 3. Lister les champs du PDF
doc = fitz.open(pdf_src)
all_fields = {}
for page_num, page in enumerate(doc):
    for w in page.widgets():
        if w.field_name:
            all_fields[w.field_name] = {"page": page_num, "type": w.field_type_string, "value": w.field_value or ""}

print(f"✅ {len(all_fields)} champs détectés")

# 4. Mapper les données → champs (heuristique par nom de champ)
import re

def extract(pattern, text, default=""):
    m = re.search(pattern, text, re.IGNORECASE | re.MULTILINE)
    return m.group(1).strip() if m else default

data = data_text

mapping = {}
for field_name, info in all_fields.items():
    fn = field_name.lower()
    val = ""

    # Nom de naissance / nom d'usage
    if any(k in fn for k in ["nom_naissance", "nom naissance", "nomnaiss"]):
        val = extract(r"Nom de naissance\s*:.*?([A-Z][A-Z\s]+)", data)
    elif any(k in fn for k in ["nom_usage", "nom usage", "nomusage"]):
        val = extract(r"Nom d.usage.*?:\s*([^\n_]+)", data)
    elif fn.startswith("nom") and "conjoint" not in fn and "proche" not in fn:
        val = extract(r"(?:Madame|Monsieur)\s*:\s*\w+\s+([A-Z][A-Z]+)", data) or \
              extract(r"Nom.*?:\s*([A-Z][A-Z\s]+)", data)

    # Prénom
    elif any(k in fn for k in ["prenom", "prénom"]) and "conjoint" not in fn and "proche" not in fn:
        val = extract(r"Prénom.*?:\s*([^\n_]+)", data)

    # Date de naissance
    elif any(k in fn for k in ["ddn", "date_naiss", "datenaiss", "né_le", "nele"]):
        val = extract(r"Date de naissance\s*:\s*(\d{1,2}/\d{1,2}/\d{4})", data)

    # Commune de naissance
    elif any(k in fn for k in ["commune_naiss", "ville_naiss", "lieu_naiss"]):
        val = extract(r"Commune de naissance\s*:\s*([^\n_]+)", data)

    # Département naissance
    elif any(k in fn for k in ["dept_naiss", "dep_naiss", "departement_naiss"]):
        val = extract(r"Département de naissance\s*:\s*([^\n_]+)", data)

    # Numéro sécu
    elif any(k in fn for k in ["secu", "nir", "securite_sociale", "num_ss"]):
        val = extract(r"Numéro de sécurité sociale.*?:\s*([\d\s]+)", data).replace(" ","")

    # Adresse
    elif any(k in fn for k in ["adresse", "rue", "voie"]) and "mail" not in fn and "email" not in fn:
        val = extract(r"Adresse.*?:\s*([^\n_]+)", data)

    # Code postal
    elif any(k in fn for k in ["cp", "code_postal", "codepostal"]):
        val = extract(r"Code postal\s*:\s*(\d{5})", data)

    # Commune / ville
    elif any(k in fn for k in ["commune", "ville", "localite"]) and "naiss" not in fn:
        val = extract(r"Commune\s*:\s*([A-Z][^\n_]+)", data)

    # Téléphone
    elif any(k in fn for k in ["tel", "phone", "portable", "mobile"]):
        val = extract(r"(?:Numéro de téléphone|Tél|Mobile)\s*:\s*([\d\s\+\.]+)", data).replace(" ","")

    # Email
    elif any(k in fn for k in ["email", "mail", "courriel"]):
        val = extract(r"(?:e-mail|email|courriel)\s*:\s*([^\s\n_]+@[^\s\n_]+)", data, re.IGNORECASE)

    # Conjoint nom
    elif "conjoint" in fn and any(k in fn for k in ["nom"]):
        val = extract(r"Papa.*?Nom.*?:\s*([A-Z][A-Z\s]+)", data) or \
              extract(r"conjoint.*?nom.*?:\s*([A-Z][A-Z\s]+)", data)

    # Conjoint prénom
    elif "conjoint" in fn and any(k in fn for k in ["prenom"]):
        val = extract(r"Papa.*?Prénom.*?:\s*([^\n_]+)", data)

    # Conjoint date naiss
    elif "conjoint" in fn and any(k in fn for k in ["ddn", "naiss"]):
        val = extract(r"Papa.*?Date de naissance.*?:\s*(\d{1,2}/\d{1,2}/\d{4})", data)

    # Conjoint secu
    elif "conjoint" in fn and any(k in fn for k in ["secu", "nir"]):
        val = extract(r"Papa.*?Numéro de sécurité sociale.*?:\s*([\d\s]+)", data).replace(" ","")

    # Proche aidant nom
    elif any(k in fn for k in ["proche", "aidant", "contact"]) and "nom" in fn:
        val = extract(r"Vous.*?Nom\s*:\s*([^\n_]+)", data)

    # Proche aidant prénom
    elif any(k in fn for k in ["proche", "aidant", "contact"]) and "prenom" in fn:
        val = extract(r"Vous.*?Prénom.*?:\s*([^\n_]+)", data)

    # Proche aidant tel
    elif any(k in fn for k in ["proche", "aidant", "contact"]) and "tel" in fn:
        val = extract(r"Vous.*?téléphone.*?:\s*([\d\s\+\.]+)", data)

    # Proche aidant email
    elif any(k in fn for k in ["proche", "aidant", "contact"]) and "mail" in fn:
        val = extract(r"Vous.*?e-mail.*?:\s*([^\s\n_]+@[^\s\n_]+)", data, re.IGNORECASE)

    if val and val.strip():
        mapping[field_name] = val.strip()

print(f"✅ {len(mapping)} champs mappés")

# 5. Appliquer les valeurs
doc2 = fitz.open(pdf_src)
filled = 0
for page in doc2:
    for w in page.widgets():
        if w.field_name in mapping:
            try:
                w.field_value = mapping[w.field_name]
                w.update()
                filled += 1
            except Exception as e:
                pass

doc2.save("${params.output_path}")
print(f"✅ PDF sauvegardé : ${params.output_path} ({os.path.getsize('${params.output_path}')} octets)")
print(f"✅ {filled} champs remplis sur {len(all_fields)} disponibles")
print(f"\\n--- Mapping appliqué ---")
for k, v in mapping.items():
    print(f"  {k}: {v}")
`;

  return await executeScript({
    language: 'python',
    code: script,
    description: `Remplissage PDF : ${params.output_path}`,
    save_as: 'fill-pdf-form',
    timeout_seconds: 120,
  });
}

/**
 * Liste les scripts sauvegardés dans la bibliothèque sandbox
 */
async function executeListScripts() {
  const { listScripts } = await import('../db/scripts.js');
  const scripts = listScripts();
  return {
    success: true,
    scripts,
    count: scripts.length,
    hint: scripts.length > 0
      ? 'Utilise run_script avec le name exact pour réexécuter sans réécrire le code'
      : 'Aucun script sauvegardé. Utilise execute_script avec save_as pour en créer.'
  };
}

/**
 * Exécute un script sauvegardé par son nom
 */
async function executeRunScript(params: { name: string; env_overrides?: Record<string, string> }) {
  const { getScript } = await import('../db/scripts.js');
  const script = getScript(params.name);
  if (!script) {
    return { success: false, error: `Script "${params.name}" introuvable. Utilise list_scripts pour voir les scripts disponibles.` };
  }
  console.log(`[TOOL] run_script: ${params.name} (${script.language})`);
  return await executeScript({
    language: script.language,
    code: script.code,
    description: `[run_script] ${script.description}`,
    timeout_seconds: 120,
  });
}

// ==================== WEB SEARCH (Brave Search API) ====================

async function executeWebSearch(params: { query: string; count?: number }) {
  if (!CONFIG.braveSearchApiKey) {
    return {
      success: false,
      error: 'Brave Search non configuré. Ajouter BRAVE_SEARCH_API_KEY dans le .env.'
    };
  }

  const count = Math.min(params.count ?? 10, 20);
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(params.query)}&count=${count}&search_lang=fr&country=fr`;

  console.log(`[TOOL] web_search: "${params.query}" (${count} résultats)`);

  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Subscription-Token': CONFIG.braveSearchApiKey
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Brave Search API ${response.status}: ${body}`);
    }

    const data = await response.json() as any;
    const results = (data.web?.results ?? []).map((r: any) => ({
      title: r.title,
      url: r.url,
      description: r.description ?? ''
    }));

    return {
      success: true,
      query: params.query,
      count: results.length,
      results
    };
  } catch (err: any) {
    console.error('[TOOL] web_search failed:', err.message);
    return { success: false, error: err.message };
  }
}
