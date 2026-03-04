import { CONFIG } from '../config/index.js';

// Types des bases Notion disponibles
export type NotionDatabase =
  | 'inbox'
  | 'todo'
  | 'idees'
  | 'lectures'
  | 'objectifs'
  | 'courses'
  | 'sante';

// Structure d'une entrée Notion
interface NotionEntry {
  id: string;
  database: NotionDatabase;
  title: string;
  content?: string;
  tags?: string[];
  priority?: 'haute' | 'moyenne' | 'basse';
  createdAt: string;
  url?: string;
}

// Stockage mock en mémoire (persisté dans SQLite via un système de "mock store")
const mockDatabase: Map<string, NotionEntry[]> = new Map();

// Initialiser les bases vides
const databases: NotionDatabase[] = ['inbox', 'todo', 'idees', 'lectures', 'objectifs', 'courses', 'sante'];
databases.forEach(db => mockDatabase.set(db, []));

/**
 * Génère un ID unique style Notion
 */
function generateNotionId(): string {
  return Array.from({ length: 32 }, () => 
    '0123456789abcdef'[Math.floor(Math.random() * 16)]
  ).join('');
}

/**
 * Génère une URL mock style Notion
 */
function generateNotionUrl(database: NotionDatabase, entryId: string): string {
  const dbId = CONFIG.notionDatabases[database] || generateNotionId();
  return `https://notion.so/${database}-${entryId.substring(0, 8)}`;
}

/**
 * Vérifie si Notion est configuré (vrai connecteur)
 */
export function isNotionConfigured(): boolean {
  return !!CONFIG.notionApiKey && databases.every(db => !!CONFIG.notionDatabases[db]);
}

/**
 * Ajoute une entrée dans Notion
 * 
 * @param database - Base cible (inbox, idees, lectures, etc.)
 * @param title - Titre de l'entrée
 * @param content - Contenu détaillé (optionnel)
 * @param tags - Tags pour catégoriser (optionnel)
 * @param priority - Priorité (optionnel)
 * @returns Résultat de l'opération
 */
export async function addToNotion({
  database,
  title,
  content,
  tags,
  priority
}: {
  database: NotionDatabase;
  title: string;
  content?: string;
  tags?: string[];
  priority?: 'haute' | 'moyenne' | 'basse';
}): Promise<{ success: boolean; id?: string; url?: string; mock?: boolean; error?: string }> {
  
  // Validation
  if (!database || !databases.includes(database)) {
    return { success: false, error: `Base "${database}" invalide. Bases disponibles: ${databases.join(', ')}` };
  }
  
  if (!title || title.trim().length === 0) {
    return { success: false, error: 'Titre requis' };
  }

  // Mode réel : appel API Notion
  if (isNotionConfigured()) {
    try {
      const result = await addToNotionReal({ database, title, content, tags, priority });
      console.log(`[NOTION] Ajouté dans ${database}: "${title.substring(0, 50)}..."`);
      return result;
    } catch (err) {
      console.error(`[NOTION] Erreur: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  // Mode mock : stockage en mémoire
  const entryId = generateNotionId();
  const entry: NotionEntry = {
    id: entryId,
    database,
    title: title.trim(),
    content: content?.trim(),
    tags: tags || [],
    priority,
    createdAt: new Date().toISOString(),
    url: generateNotionUrl(database, entryId)
  };

  // Sauvegarder dans le mock
  const dbEntries = mockDatabase.get(database) || [];
  dbEntries.push(entry);
  mockDatabase.set(database, dbEntries);

  console.log(`[NOTION MOCK] Ajouté dans ${database}: "${title.substring(0, 50)}${title.length > 50 ? '...' : ''}"`);
  console.log(`[NOTION MOCK]   → ${dbEntries.length} entrée(s) dans ${database}`);

  return {
    success: true,
    id: entryId,
    url: entry.url,
    mock: true
  };
}

/**
 * Recherche dans Notion
 * 
 * @param query - Termes de recherche
 * @param database - Base spécifique ou 'all' pour toutes
 * @param limit - Nombre max de résultats
 * @returns Liste des entrées trouvées
 */
export async function searchNotion({
  query,
  database = 'all',
  limit = 5
}: {
  query: string;
  database?: NotionDatabase | 'all';
  limit?: number;
}): Promise<{ 
  success: boolean; 
  results?: Array<{
    id: string;
    database: string;
    title: string;
    content?: string;
    tags?: string[];
    createdAt: string;
    url?: string;
  }>; 
  mock?: boolean; 
  error?: string 
}> {
  
  if (!query || query.trim().length === 0) {
    return { success: false, error: 'Requête de recherche requise' };
  }

  const searchTerm = query.toLowerCase().trim();

  // Mode réel : appel API Notion
  if (isNotionConfigured()) {
    try {
      const result = await searchNotionReal({ query, database, limit });
      console.log(`[NOTION] Recherche "${query}": ${result.results?.length || 0} résultat(s)`);
      return result;
    } catch (err) {
      console.error(`[NOTION] Erreur recherche: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  // Mode mock : recherche dans le stockage en mémoire
  const results: NotionEntry[] = [];
  const targetDatabases = database === 'all' ? databases : [database];

  for (const db of targetDatabases) {
    const entries = mockDatabase.get(db) || [];
    const matches = entries.filter(entry => 
      entry.title.toLowerCase().includes(searchTerm) ||
      entry.content?.toLowerCase().includes(searchTerm) ||
      entry.tags?.some(tag => tag.toLowerCase().includes(searchTerm))
    );
    results.push(...matches);
  }

  // Trier par date décroissante et limiter
  const sortedResults = results
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);

  console.log(`[NOTION MOCK] Recherche "${query}": ${sortedResults.length} résultat(s)`);
  if (sortedResults.length > 0) {
    sortedResults.forEach(r => {
      console.log(`[NOTION MOCK]   → [${r.database}] ${r.title.substring(0, 40)}${r.title.length > 40 ? '...' : ''}`);
    });
  }

  return {
    success: true,
    results: sortedResults.map(r => ({
      id: r.id,
      database: r.database,
      title: r.title,
      content: r.content,
      tags: r.tags,
      createdAt: r.createdAt,
      url: r.url
    })),
    mock: true
  };
}

/**
 * Récupère les statistiques des bases mock
 */
export function getMockStats(): Record<string, number> {
  const stats: Record<string, number> = {};
  databases.forEach(db => {
    stats[db] = (mockDatabase.get(db) || []).length;
  });
  return stats;
}

/**
 * Réinitialise le mock (pour les tests)
 */
export function resetMock(): void {
  databases.forEach(db => mockDatabase.set(db, []));
  console.log('[NOTION MOCK] Bases réinitialisées');
}

/**
 * Lit les entrées récentes d'une base Notion (pour suivi tâches/captures)
 */
export async function getNotionTasks({
  filter,
  limit = 15
}: {
  filter: 'pending' | 'overdue' | 'today' | 'all';
  limit?: number;
}): Promise<Array<{ id: string; title: string; tags: string[]; date: string | null; url: string; database: string }>> {
  if (!isNotionConfigured()) return [];

  const today = new Date().toISOString().split('T')[0];
  const dbId = CONFIG.notionDatabases['inbox'];
  if (!dbId) return [];

  const filterBlock: any = filter === 'overdue'
    ? { and: [{ property: 'Date', date: { before: today } }, { property: 'Date', date: { is_not_empty: true } }] }
    : filter === 'today'
    ? { property: 'Date', date: { equals: today } }
    : undefined;

  try {
    const body: any = { page_size: limit, sorts: [{ timestamp: 'created_time', direction: 'descending' }] };
    if (filterBlock) body.filter = filterBlock;

    const response = await fetch(`${NOTION_API_BASE}/databases/${dbId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) throw new Error(`Notion query error: ${response.status}`);

    const data = await response.json() as { results: any[] };
    return data.results.map((r: any) => ({
      id: r.id,
      title: r.properties?.Nom?.title?.[0]?.text?.content || 'Sans titre',
      tags: r.properties?.Tags?.multi_select?.map((t: any) => t.name) || [],
      date: r.properties?.Date?.date?.start || null,
      url: r.url,
      database: 'inbox'
    }));
  } catch (err) {
    console.error(`[NOTION] getNotionTasks error: ${err.message}`);
    return [];
  }
}

/**
 * Met à jour les propriétés d'une page Notion
 */
export async function updateNotionPage(
  pageId: string,
  updates: { status?: string; due_date?: string; priority?: string }
): Promise<{ success: boolean; id?: string; url?: string; error?: string }> {
  if (!isNotionConfigured()) return { success: false, error: 'Notion non configuré' };

  const properties: any = {};

  if (updates.due_date) {
    properties['Date'] = { date: { start: updates.due_date } };
  }
  if (updates.status === 'fait') {
    // Pour la base courses : cocher "Acheté"
    properties['Acheté'] = { checkbox: true };
  }

  if (Object.keys(properties).length === 0) {
    return { success: false, error: 'Aucune mise à jour valide pour Notion' };
  }

  try {
    const response = await fetch(`${NOTION_API_BASE}/pages/${pageId}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ properties })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion update error: ${response.status}`);
    }

    const data = await response.json() as { id: string; url: string };
    return { success: true, id: data.id, url: data.url };
  } catch (err) {
    console.error(`[NOTION] updateNotionPage error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ==================== PAGES PROJETS ====================

/**
 * Crée une page projet dans Notion (au niveau workspace)
 * Template : description + Notes & Actions + Historique
 */
export async function createProjectPage({
  name,
  domain,
  description,
  keywords
}: {
  name: string;
  domain: 'pro' | 'perso';
  description?: string;
  keywords?: string[];
}): Promise<{ success: boolean; id?: string; url?: string; error?: string }> {
  if (!CONFIG.notionApiKey) return { success: false, error: 'Notion non configuré' };

  const emoji = domain === 'pro' ? '💼' : '🏠';
  const today = new Date().toLocaleDateString('fr-FR');
  const keywordsStr = keywords?.length ? keywords.join(', ') : '';

  // Sections nommées comme toggles — leurs IDs seront récupérés après création
  const SECTION_LABELS: Record<string, string> = {
    actions:   '🎯 En cours',
    notes:     '📝 Notes',
    journal:   '📅 Journal',
    resources: '🔗 Ressources',
  };

  const children: any[] = [
    // Contexte (callout)
    {
      object: 'block', type: 'callout',
      callout: {
        rich_text: [{ type: 'text', text: { content: description || `Projet ${domain} — ${name}` } }],
        icon: { type: 'emoji', emoji: '📋' }
      }
    },
    // Métadonnées
    {
      object: 'block', type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: {
          content: `${emoji} ${domain.toUpperCase()} · 📅 ${today}${keywordsStr ? ' · 🏷️ ' + keywordsStr : ''}`
        }, annotations: { color: 'gray' } }]
      }
    },
    { object: 'block', type: 'divider', divider: {} },
    // 4 sections en toggle
    ...Object.values(SECTION_LABELS).map(label => ({
      object: 'block', type: 'toggle',
      toggle: {
        rich_text: [{ type: 'text', text: { content: label }, annotations: { bold: true } }],
        children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [] } }]
      }
    }))
  ];

  try {
    const parentPageId = await getOrCreateProjectContainer(domain);

    const response = await fetch(`${NOTION_API_BASE}/pages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        parent: { type: 'page_id', page_id: parentPageId },
        icon: { type: 'emoji', emoji },
        properties: { title: [{ type: 'text', text: { content: name } }] },
        children
      })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion page creation error: ${response.status}`);
    }

    const data = await response.json() as { id: string; url: string };
    console.log(`[NOTION] Project page created: "${name}" → ${data.id}`);

    // Récupérer les IDs des toggles pour pouvoir y appender ensuite
    try {
      await new Promise(r => setTimeout(r, 500)); // laisser Notion indexer
      const blocksResp = await fetch(`${NOTION_API_BASE}/blocks/${data.id}/children`, {
        headers: { 'Authorization': `Bearer ${CONFIG.notionApiKey}`, 'Notion-Version': '2022-06-28' }
      });
      if (blocksResp.ok) {
        const blocksData = await blocksResp.json() as { results: any[] };
        const toggles = blocksData.results.filter(b => b.type === 'toggle');
        const sectionIds: Record<string, string> = {};
        const sectionKeys = Object.keys(SECTION_LABELS);
        toggles.forEach((t, i) => {
          if (sectionKeys[i]) sectionIds[sectionKeys[i]] = t.id;
        });
        if (Object.keys(sectionIds).length > 0) {
          updateProjectSectionIds(data.id, sectionIds);
          console.log(`[NOTION] Section IDs saved for "${name}":`, sectionIds);
        }
      }
    } catch (e: any) {
      console.warn('[NOTION] Could not fetch section block IDs:', e.message);
    }

    return { success: true, id: data.id, url: data.url };
  } catch (err: any) {
    console.error(`[NOTION] createProjectPage error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

/**
 * Convertit un bloc Notion en ligne de texte lisible
 */
function blockToText(block: any): string {
  const type = block.type;
  const content = block[type];
  if (!content) return '';

  const getRichText = (rt: any[]) => (rt || []).map((t: any) => t.text?.content || '').join('');

  switch (type) {
    case 'heading_1': return `# ${getRichText(content.rich_text)}`;
    case 'heading_2': return `## ${getRichText(content.rich_text)}`;
    case 'heading_3': return `### ${getRichText(content.rich_text)}`;
    case 'paragraph': return getRichText(content.rich_text);
    case 'bulleted_list_item': return `• ${getRichText(content.rich_text)}`;
    case 'numbered_list_item': return `• ${getRichText(content.rich_text)}`;
    case 'callout': return `${content.icon?.emoji || '💡'} ${getRichText(content.rich_text)}`;
    case 'toggle': return `▶ ${getRichText(content.rich_text)}`;
    case 'quote': return `> ${getRichText(content.rich_text)}`;
    case 'divider': return '---';
    case 'child_page': return `📄 ${content.title}`;
    case 'child_database': return `🗃️ ${content.title}`;
    default: return '';
  }
}

/**
 * Lit le contenu d'une page projet Notion et retourne un résumé
 */
export async function getProjectPage(pageId: string): Promise<{
  success: boolean;
  title?: string;
  content?: string;
  url?: string;
  error?: string;
}> {
  if (!CONFIG.notionApiKey) return { success: false, error: 'Notion non configuré' };

  try {
    const [pageResp, blocksResp] = await Promise.all([
      fetch(`${NOTION_API_BASE}/pages/${pageId}`, {
        headers: { 'Authorization': `Bearer ${CONFIG.notionApiKey}`, 'Notion-Version': '2022-06-28' }
      }),
      fetch(`${NOTION_API_BASE}/blocks/${pageId}/children?page_size=50`, {
        headers: { 'Authorization': `Bearer ${CONFIG.notionApiKey}`, 'Notion-Version': '2022-06-28' }
      })
    ]);

    if (!pageResp.ok) throw new Error(`Page not found: ${pageId}`);
    if (!blocksResp.ok) throw new Error(`Cannot read blocks for page: ${pageId}`);

    const page = await pageResp.json() as any;
    const blocksData = await blocksResp.json() as { results: any[] };

    const titleArr = page.properties?.title?.title || [];
    const title = titleArr.map((t: any) => t.text?.content || '').join('');
    const url = page.url;

    const lines = blocksData.results
      .map(blockToText)
      .filter(l => l.length > 0);

    return { success: true, title, content: lines.join('\n'), url };
  } catch (err: any) {
    console.error(`[NOTION] getProjectPage error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

/**
 * Cherche une page Notion par son titre exact ou approchant
 */
export async function findPageByName(name: string): Promise<{
  id: string;
  title: string;
  url: string;
} | null> {
  if (!CONFIG.notionApiKey) return null;

  try {
    const response = await fetch(`${NOTION_API_BASE}/search`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: name,
        filter: { value: 'page', property: 'object' },
        page_size: 5
      })
    });

    if (!response.ok) return null;

    const data = await response.json() as { results: any[] };
    const nameLower = name.toLowerCase().trim();

    // Priorité : 1) correspondance exacte, 2) titre contient le nom
    let exactMatch: any = null;
    let partialMatch: any = null;

    for (const r of data.results) {
      const titleArr = r.properties?.title?.title || [];
      const title = titleArr.map((t: any) => t.text?.content || '').join('').trim();
      const titleLower = title.toLowerCase();

      if (!title) continue;

      if (titleLower === nameLower) {
        exactMatch = { id: r.id, title, url: r.url };
        break;
      } else if (!partialMatch && titleLower.includes(nameLower)) {
        partialMatch = { id: r.id, title, url: r.url };
      }
    }
    return exactMatch || partialMatch || null;
  } catch (err: any) {
    console.error(`[NOTION] findPageByName error: ${err.message}`);
    return null;
  }
}

/**
 * Ajoute une note ou action horodatée dans une page projet Notion
 */
export async function appendToProjectPage(
  pageId: string,
  content: string,
  section: 'notes' | 'actions' | 'journal' | 'resources' | 'note' | 'action' | 'info' = 'journal'
): Promise<{ success: boolean; error?: string }> {
  // Normaliser les anciens types
  const sectionMap: Record<string, 'notes' | 'actions' | 'journal' | 'resources'> = {
    note: 'notes', action: 'actions', info: 'notes'
  };
  const normalizedSection = (sectionMap[section] ?? section) as 'notes' | 'actions' | 'journal' | 'resources';
  if (!CONFIG.notionApiKey) return { success: false, error: 'Notion non configuré' };

  const now = new Date().toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  const sectionEmoji: Record<string, string> = {
    actions: '⚡', notes: '📝', journal: '📅', resources: '🔗'
  };
  const emoji = sectionEmoji[normalizedSection] || '📝';
  const fullText = `${emoji} [${now}] ${content}`;

  // Choisir le bloc cible : toggle de la section si connu, sinon fin de page
  let targetBlockId = pageId;
  try {
    const project = getProjectByNotionId(pageId);
    if (project?.notion_section_ids) {
      const sectionIds = JSON.parse(project.notion_section_ids);
      if (sectionIds[normalizedSection]) targetBlockId = sectionIds[normalizedSection];
    }
  } catch (_) {}

  const blockType = normalizedSection === 'actions' ? 'to_do' : 'bulleted_list_item';
  const blockContent = blockType === 'to_do'
    ? { to_do: { rich_text: [{ type: 'text', text: { content: fullText } }], checked: false } }
    : { bulleted_list_item: { rich_text: [{ type: 'text', text: { content: fullText } }] } };

  try {
    const response = await fetch(`${NOTION_API_BASE}/blocks/${targetBlockId}/children`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ children: [{ object: 'block', type: blockType, ...blockContent }] })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion append error: ${response.status}`);
    }

    return { success: true };
  } catch (err: any) {
    console.error(`[NOTION] appendToProjectPage error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ==================== MODE RÉEL (API NOTION) ====================

const NOTION_API_BASE = 'https://api.notion.com/v1';

import { getNotionContainer, setNotionContainer, updateProjectSectionIds, getProjectByNotionId } from '../db/projects.js';

/**
 * Retourne l'ID de la page conteneur Pro ou Perso.
 * La crée automatiquement sous INBOX si elle n'existe pas encore.
 */
async function getOrCreateProjectContainer(domain: 'pro' | 'perso'): Promise<string> {
  // 1. Cache SQLite
  const cached = getNotionContainer(domain);
  if (cached) return cached;

  const emoji = domain === 'pro' ? '💼' : '🏠';
  const label = domain === 'pro' ? 'Projets Pro' : 'Projets Perso';
  const parentPageId = CONFIG.NOTION_PROJECTS_PARENT_ID || '308f469c-7352-8088-bf5b-ceb6666992b5';

  const response = await fetch(`${NOTION_API_BASE}/pages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.notionApiKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      parent: { type: 'page_id', page_id: parentPageId },
      icon: { type: 'emoji', emoji },
      properties: { title: [{ type: 'text', text: { content: label } }] },
      children: [{
        object: 'block', type: 'callout',
        callout: {
          rich_text: [{ type: 'text', text: { content: `Conteneur des projets ${domain}. Créé automatiquement par le Dispatcher.` } }],
          icon: { type: 'emoji', emoji }
        }
      }]
    })
  });

  if (!response.ok) throw new Error(`Notion container creation error: ${response.status}`);
  const data = await response.json() as { id: string };
  setNotionContainer(domain, data.id);
  console.log(`[NOTION] Container "${label}" créé → ${data.id}`);
  return data.id;
}

async function addToNotionReal({
  database,
  title,
  content,
  tags,
  priority
}: {
  database: NotionDatabase;
  title: string;
  content?: string;
  tags?: string[];
  priority?: 'haute' | 'moyenne' | 'basse';
}): Promise<{ success: boolean; id?: string; url?: string; error?: string }> {
  
  const dbId = CONFIG.notionDatabases[database];
  
  if (!dbId) {
    throw new Error(`Base ${database} non configurée`);
  }

  // Construction du payload Notion
  const properties: any = {
    'Nom': {
      title: [{ text: { content: title } }]
    }
  };

  // Propriétés optionnelles selon la base
  // inbox : Tags (multi_select)
  if (database === 'inbox' && tags && tags.length > 0) {
    properties['Tags'] = { multi_select: tags.map(tag => ({ name: tag })) };
  }
  // idees : Statut
  if (database === 'idees' && priority) {
    const statutMap: Record<string, string> = { haute: 'en cours', moyenne: 'idée', basse: 'idée' };
    properties['Statut'] = { select: { name: statutMap[priority] || 'idée' } };
  }

  // Corps de la page si contenu fourni (paragraphes de 2000 chars max)
  const children: any[] = [];
  if (content) {
    const chunks = content.match(/.{1,2000}/gs) || [];
    chunks.forEach(chunk => children.push({
      object: 'block', type: 'paragraph',
      paragraph: { rich_text: [{ type: 'text', text: { content: chunk } }] }
    }));
  }

  const response = await fetch(`${NOTION_API_BASE}/pages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.notionApiKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      parent: { database_id: dbId },
      properties,
      ...(children.length > 0 ? { children } : {})
    })
  });

  if (!response.ok) {
    const error = await response.json() as { message?: string };
    throw new Error(error.message || `Erreur Notion: ${response.status}`);
  }

  const data = await response.json() as { id: string; url: string };

  return { success: true, id: data.id, url: data.url };
}

async function searchNotionReal({
  query,
  database,
  limit
}: {
  query: string;
  database: NotionDatabase | 'all';
  limit: number;
}): Promise<{ success: boolean; results?: any[]; error?: string }> {

  // Recherche via l'API Notion Search
  const response = await fetch(`${NOTION_API_BASE}/search`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.notionApiKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      query,
      page_size: limit
    })
  });

  if (!response.ok) {
    const error = await response.json() as { message?: string };
    throw new Error(error.message || `Erreur Notion: ${response.status}`);
  }

  const data = await response.json() as { results?: any[] };

  // Filtrer par database si spécifié
  let results = data.results || [];

  if (database !== 'all') {
    const dbId = CONFIG.notionDatabases[database];
    results = results.filter((r: any) => r.parent?.database_id === dbId);
  }

  return {
    success: true,
    results: results.map((r: any) => ({
      id: r.id,
      database: database === 'all' ? 'unknown' : database,
      title: r.properties?.Nom?.title?.[0]?.text?.content ||
             r.properties?.Name?.title?.[0]?.text?.content ||
             'Sans titre',
      url: r.url
    }))
  };
}

// ==================== TODO (Base Notion personnelle) ====================

export interface NotionTodo {
  id: string;
  titre: string;
  statut: string | null;
  echeance: string | null;
  contenu: string | null;
  categorie: string | null;
  url: string;
}

/**
 * Crée une tâche dans la base Todo Notion
 */
export async function createTodo({
  titre,
  statut = 'À faire',
  echeance,
  contenu,
  categorie
}: {
  titre: string;
  statut?: string;
  echeance?: string;
  contenu?: string;
  categorie?: string;
}): Promise<{ success: boolean; id?: string; url?: string; mock?: boolean; error?: string }> {
  const dbId = CONFIG.notionDatabases['todo'];

  if (!CONFIG.notionApiKey || !dbId) {
    console.log(`[NOTION MOCK] createTodo: ${titre}`);
    return { success: true, id: generateNotionId(), url: 'mock://todo', mock: true };
  }

  const properties: any = {
    'Titre': { title: [{ text: { content: titre } }] }
  };
  if (statut) properties['Statut'] = { select: { name: statut } };
  if (echeance) properties['Échéance'] = { date: { start: echeance } };
  if (contenu) properties['Contenu'] = { rich_text: [{ text: { content: contenu } }] };
  if (categorie) properties['Catégorie'] = { select: { name: categorie } };

  try {
    const response = await fetch(`${NOTION_API_BASE}/pages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ parent: { database_id: dbId }, properties })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion createTodo error: ${response.status}`);
    }

    const data = await response.json() as { id: string; url: string };
    console.log(`[NOTION] Todo créé: "${titre}" → ${data.id}`);
    return { success: true, id: data.id, url: data.url };
  } catch (err: any) {
    console.error(`[NOTION] createTodo error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

/**
 * Lit les tâches de la base Todo Notion
 */
export async function readTodos({
  filter = 'pending',
  limit = 15
}: {
  filter?: 'pending' | 'today' | 'overdue' | 'all';
  limit?: number;
}): Promise<NotionTodo[]> {
  const dbId = CONFIG.notionDatabases['todo'];
  if (!CONFIG.notionApiKey || !dbId) return [];

  const today = new Date().toISOString().split('T')[0];
  let filterBlock: any;

  switch (filter) {
    case 'pending':
      filterBlock = {
        or: [
          { property: 'Statut', select: { equals: 'À faire' } },
          { property: 'Statut', select: { equals: 'Prioritaire' } },
          { property: 'Statut', select: { equals: 'Top 1' } },
          { property: 'Statut', select: { equals: 'Suivi' } },
          { property: 'Statut', select: { is_empty: true } }
        ]
      };
      break;
    case 'today':
      filterBlock = { property: 'Échéance', date: { equals: today } };
      break;
    case 'overdue':
      filterBlock = {
        and: [
          { property: 'Échéance', date: { before: today } },
          { property: 'Échéance', date: { is_not_empty: true } }
        ]
      };
      break;
    default:
      filterBlock = undefined;
  }

  try {
    const body: any = {
      page_size: limit,
      sorts: [
        { property: 'Statut', direction: 'ascending' },
        { timestamp: 'created_time', direction: 'descending' }
      ]
    };
    if (filterBlock) body.filter = filterBlock;

    const response = await fetch(`${NOTION_API_BASE}/databases/${dbId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) throw new Error(`Notion readTodos error: ${response.status}`);

    const data = await response.json() as { results: any[] };
    return data.results.map((r: any) => ({
      id: r.id,
      titre: r.properties?.Titre?.title?.[0]?.text?.content || 'Sans titre',
      statut: r.properties?.Statut?.select?.name || null,
      echeance: r.properties?.Échéance?.date?.start || null,
      contenu: r.properties?.Contenu?.rich_text?.[0]?.text?.content || null,
      categorie: r.properties?.Catégorie?.select?.name || null,
      url: r.url
    }));
  } catch (err: any) {
    console.error(`[NOTION] readTodos error: ${err.message}`);
    return [];
  }
}

/**
 * Met à jour une tâche Todo dans Notion
 */
export async function updateTodo(
  pageId: string,
  updates: {
    statut?: string;
    echeance?: string;
    contenu?: string;
    categorie?: string;
  }
): Promise<{ success: boolean; id?: string; url?: string; error?: string }> {
  if (!CONFIG.notionApiKey) return { success: false, error: 'Notion non configuré' };

  const properties: any = {};
  if (updates.statut)    properties['Statut']    = { select: { name: updates.statut } };
  if (updates.echeance)  properties['Échéance']  = { date: { start: updates.echeance } };
  if (updates.contenu)   properties['Contenu']   = { rich_text: [{ text: { content: updates.contenu } }] };
  if (updates.categorie) properties['Catégorie'] = { select: { name: updates.categorie } };

  if (Object.keys(properties).length === 0) {
    return { success: false, error: 'Aucune mise à jour fournie' };
  }

  try {
    const response = await fetch(`${NOTION_API_BASE}/pages/${pageId}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ properties })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion updateTodo error: ${response.status}`);
    }

    const data = await response.json() as { id: string; url: string };
    return { success: true, id: data.id, url: data.url };
  } catch (err: any) {
    console.error(`[NOTION] updateTodo error: ${err.message}`);
    return { success: false, error: err.message };
  }
}

/**
 * Cherche une tâche Todo par son titre (correspondance partielle)
 */
export async function findTodoByTitle(titleSearch: string): Promise<NotionTodo[]> {
  const dbId = CONFIG.notionDatabases['todo'];
  if (!CONFIG.notionApiKey || !dbId) return [];

  try {
    const response = await fetch(`${NOTION_API_BASE}/databases/${dbId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        filter: { property: 'Titre', title: { contains: titleSearch } },
        page_size: 5
      })
    });

    if (!response.ok) throw new Error(`Notion findTodoByTitle error: ${response.status}`);

    const data = await response.json() as { results: any[] };
    return data.results.map((r: any) => ({
      id: r.id,
      titre: r.properties?.Titre?.title?.[0]?.text?.content || 'Sans titre',
      statut: r.properties?.Statut?.select?.name || null,
      echeance: r.properties?.Échéance?.date?.start || null,
      contenu: r.properties?.Contenu?.rich_text?.[0]?.text?.content || null,
      categorie: r.properties?.Catégorie?.select?.name || null,
      url: r.url
    }));
  } catch (err: any) {
    console.error(`[NOTION] findTodoByTitle error: ${err.message}`);
    return [];
  }
}

/**
 * Récupère une tâche Todo par son ID de page Notion
 */
export async function getTodoById(pageId: string): Promise<NotionTodo | null> {
  if (!CONFIG.notionApiKey) return null;

  try {
    const response = await fetch(`${NOTION_API_BASE}/pages/${pageId}`, {
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
      }
    });

    if (!response.ok) return null;

    const r = await response.json() as any;
    return {
      id: r.id,
      titre: r.properties?.Titre?.title?.[0]?.text?.content || 'Sans titre',
      statut: r.properties?.Statut?.select?.name || null,
      echeance: r.properties?.Échéance?.date?.start || null,
      contenu: r.properties?.Contenu?.rich_text?.[0]?.text?.content || null,
      categorie: r.properties?.Catégorie?.select?.name || null,
      url: r.url
    };
  } catch (err: any) {
    console.error(`[NOTION] getTodoById error: ${err.message}`);
    return null;
  }
}

/**
 * Archive une page Notion (équivalent suppression — non récupérable depuis l'API).
 * Utilisé pour "Ignorer" une idée capturée.
 */
export async function archiveNotionPage(pageId: string): Promise<{ success: boolean; error?: string }> {
  if (!CONFIG.notionApiKey) return { success: false, error: 'Notion non configuré' };

  try {
    const response = await fetch(`${NOTION_API_BASE}/pages/${pageId}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${CONFIG.notionApiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ archived: true })
    });

    if (!response.ok) {
      const err = await response.json() as { message?: string };
      throw new Error(err.message || `Notion archive error: ${response.status}`);
    }

    return { success: true };
  } catch (err: any) {
    console.error(`[NOTION] archiveNotionPage error: ${err.message}`);
    return { success: false, error: err.message };
  }
}
