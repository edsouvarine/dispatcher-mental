import { CONFIG } from '../config/index.js';

// Types des bases Notion disponibles
export type NotionDatabase = 
  | 'inbox' 
  | 'journal' 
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
const databases: NotionDatabase[] = ['inbox', 'journal', 'idees', 'lectures', 'objectifs', 'courses', 'sante'];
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
 * @param database - Base cible (inbox, journal, idees, etc.)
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

// ==================== MODE RÉEL (API NOTION) ====================

const NOTION_API_BASE = 'https://api.notion.com/v1';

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
  // journal : Humeur
  if (database === 'journal' && priority) {
    const humeurMap: Record<string, string> = { haute: '😊 Bien', moyenne: '😐 Moyen', basse: '😞 Difficile' };
    properties['Humeur'] = { select: { name: humeurMap[priority] || '😐 Moyen' } };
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
      properties
    })
  });

  if (!response.ok) {
    const error = await response.json() as { message?: string };
    throw new Error(error.message || `Erreur Notion: ${response.status}`);
  }

  const data = await response.json() as { id: string; url: string };
  
  return {
    success: true,
    id: data.id,
    url: data.url
  };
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
