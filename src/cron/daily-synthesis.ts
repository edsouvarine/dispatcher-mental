import { getAllFragmentsToday } from '../db/fragments.js';
import { getActiveProjects, getProjectByName } from '../db/projects.js';
import { getPendingRemindersForUser } from '../db/reminders.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { saveSummary } from '../db/summaries.js';
import { cosineSimilarity } from '../connectors/ollama.js';
import { appendToProjectPage, findPageByName } from '../connectors/notion.js';

// ==================== TYPES ====================

interface Fragment {
  id: number;
  message_text: string;
  embedding: string | null;
  domain: string;
  linked_project: string | null;
  actions_taken: string | null;
  created_at: string;
}

interface Cluster {
  fragments: Fragment[];
  project: string | null;
}

// ==================== CLUSTERING ====================

/**
 * Regroupe les fragments par similarité sémantique.
 * Algorithme glouton : le premier fragment non assigné lance un nouveau cluster,
 * on lui attache tous les fragments restants avec cosine > 0.65.
 * Les fragments sans embedding restent des singletons.
 */
function clusterFragments(fragments: Fragment[]): Cluster[] {
  const withVecs = fragments.map(f => ({
    frag: f,
    vec: f.embedding ? (JSON.parse(f.embedding) as number[]) : null,
  }));

  const assigned = new Set<number>();
  const clusters: Cluster[] = [];

  for (let i = 0; i < withVecs.length; i++) {
    if (assigned.has(i)) continue;

    const clusterFrags: Fragment[] = [withVecs[i].frag];
    assigned.add(i);

    if (withVecs[i].vec) {
      for (let j = i + 1; j < withVecs.length; j++) {
        if (assigned.has(j)) continue;
        if (withVecs[j].vec && cosineSimilarity(withVecs[i].vec!, withVecs[j].vec!) > 0.65) {
          clusterFrags.push(withVecs[j].frag);
          assigned.add(j);
        }
      }
    }

    clusters.push({ fragments: clusterFrags, project: null });
  }

  return clusters;
}

/**
 * Détecte le projet associé à un cluster :
 * 1. Si un fragment a déjà un linked_project → priorité absolue
 * 2. Sinon, matching par mots-clés du projet dans les textes du cluster
 */
function detectProjectForCluster(cluster: Cluster, projects: any[]): string | null {
  // Priorité 1 : linked_project déjà présent
  for (const f of cluster.fragments) {
    if (f.linked_project) return f.linked_project;
  }

  // Priorité 2 : matching par mots-clés
  const allText = cluster.fragments.map(f => f.message_text.toLowerCase()).join(' ');
  for (const p of projects) {
    const keywords: string[] = JSON.parse(p.keywords || '[]');
    const terms = [p.name.toLowerCase(), ...keywords.map((k: string) => k.toLowerCase())];
    if (terms.some(t => t.length > 3 && allText.includes(t))) {
      return p.name;
    }
  }

  return null;
}

// ==================== NOTION AUTO-UPDATE ====================

/**
 * Pour chaque cluster avec ≥ 2 fragments et un projet identifié,
 * ajoute un résumé de la journée dans la page Notion du projet.
 * Retourne la liste des convergences détectées (pour le message Telegram).
 */
async function updateProjectPagesForClusters(clusters: Cluster[], projects: any[]): Promise<string[]> {
  const convergences: string[] = [];
  const today = new Date().toLocaleDateString('fr-FR');

  for (const cluster of clusters) {
    if (cluster.fragments.length < 2 || !cluster.project) continue;

    // Trouver le projet en base
    const project = getProjectByName(cluster.project);
    if (!project) continue;

    // Résoudre le page_id Notion
    let pageId: string | null = project.notion_page_id || null;
    if (!pageId) {
      const page = await findPageByName(project.name);
      if (page) pageId = page.id;
    }
    if (!pageId) continue;

    // Construire le résumé du cluster
    const excerpts = cluster.fragments
      .map(f => `"${f.message_text.substring(0, 70)}${f.message_text.length > 70 ? '…' : ''}"`)
      .join(' · ');
    const summary = `Synthèse ${today} — ${cluster.fragments.length} échanges : ${excerpts}`;

    await appendToProjectPage(pageId, summary, 'info');
    convergences.push(`*${cluster.project}* (${cluster.fragments.length} msg)`);

    console.log(JSON.stringify({
      level: 'info',
      event: 'synthesis_project_updated',
      project: cluster.project,
      fragmentCount: cluster.fragments.length,
    }));
  }

  return convergences;
}

// ==================== PROMPT ====================

function buildSynthesisPrompt(
  clusters: Cluster[],
  reminders: any[],
  projects: any[],
  stats: { totalMessages: number; proCount: number; persoCount: number; clusterCount: number; convergences: string[] }
): string {
  const clusterBlocks = clusters.map((c, i) => {
    const label = c.project ? ` [${c.project}]` : '';
    const plural = c.fragments.length > 1 ? 's' : '';
    const msgs = c.fragments.map(f => {
      const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
      const tools = actions.map((a: any) => a.tool).join(', ') || 'aucune action';
      return `    • "${f.message_text}" → ${tools}`;
    }).join('\n');
    return `Groupe ${i + 1}${label} (${c.fragments.length} message${plural}):\n${msgs}`;
  }).join('\n\n');

  const convergenceNote = stats.convergences.length > 0
    ? `\nCONVERGENCES DÉTECTÉES : ${stats.convergences.join(', ')}`
    : '';

  return `Génère un résumé de la journée en DEUX FORMATS distincts :

FORMAT 1 — TELEGRAM (envoyé à l'utilisateur) :
Style concis, emojis, formatage Markdown Telegram. Max 10 lignes.
Groupe les sujets similaires. Mets en valeur les convergences si présentes.

FORMAT 2 — MÉMOIRE (stocké en base, max 300 mots) :
Paragraphe factuel sans emojis ni formatage.
Résume : actions principales, projets touchés, décisions prises, sujets en attente.
Ce résumé sera relu par le LLM dans les jours suivants pour se souvenir.

STATISTIQUES:
- Messages traités: ${stats.totalMessages} (${stats.proCount} pro, ${stats.persoCount} perso)
- Groupes sémantiques: ${stats.clusterCount}${convergenceNote}

MESSAGES DU JOUR (groupés par similarité sémantique):
${clusterBlocks}

RAPPELS EN ATTENTE:
${reminders.map(r => `- ${r.message} (${r.trigger_at})`).join('\n') || 'Aucun'}

PROJETS ACTIFS:
${projects.map(p => `- ${p.name}`).join('\n')}

RÉPONDS AU FORMAT :
---TELEGRAM---
[contenu telegram avec emojis]
---MEMOIRE---
[contenu mémoire factuel sans emojis]`;
}

// ==================== SYNTHÈSE PRINCIPALE ====================

export async function generateAndSendSynthesis(userId: string) {
  try {
    const fragments = getAllFragmentsToday(userId) as Fragment[];
    const reminders = getPendingRemindersForUser(userId);
    const projects = getActiveProjects();

    if (fragments.length === 0) {
      console.log(JSON.stringify({ level: 'info', event: 'synthesis_skipped', reason: 'no_activity' }));
      return;
    }

    // 1. Clustering sémantique
    const clusters = clusterFragments(fragments);

    // 2. Détection de projet pour chaque cluster
    for (const cluster of clusters) {
      cluster.project = detectProjectForCluster(cluster, projects);
    }

    // 3. Mise à jour auto des pages Notion projet (clusters ≥ 2 fragments)
    const convergences = await updateProjectPagesForClusters(clusters, projects);

    // 4. Génération de la synthèse LLM
    const stats = {
      totalMessages: fragments.length,
      proCount: fragments.filter(f => f.domain === 'pro').length,
      persoCount: fragments.filter(f => f.domain === 'perso').length,
      clusterCount: clusters.length,
      convergences,
    };

    const prompt = buildSynthesisPrompt(clusters, reminders, projects, stats);

    const response = await callLLM(prompt, '', {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 800,
      tools: [],
      systemPrompt: 'Tu génères des résumés quotidiens concis. Respecte strictement le format demandé.',
      taskType: 'daily_synthesis',
    });

    const textBlock = response.content.find((b: any) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') return;

    const text = (textBlock as any).text as string;
    const telegramMatch = text.match(/---TELEGRAM---\s*([\s\S]*?)(?=---MEMOIRE---|$)/);
    const memoireMatch = text.match(/---MEMOIRE---\s*([\s\S]*?)$/);

    const telegramText = telegramMatch ? telegramMatch[1].trim() : text;
    const memoireText = memoireMatch ? memoireMatch[1].trim() : text;

    // 5. Construire le message Telegram avec alerte convergence
    let convergenceAlert = '';
    if (convergences.length > 0) {
      convergenceAlert = `\n\n🔗 *Convergences :*\n${convergences.map(c => `  → ${c}`).join('\n')}`;
    }
    const header = `📊 *Résumé du ${new Date().toLocaleDateString('fr-FR')}*\n\n`;
    await sendTelegramMessage(header + telegramText + convergenceAlert);

    // 6. Sauvegarder en mémoire long terme
    const today = new Date().toISOString().split('T')[0];
    const projectsMentioned = [...new Set(
      clusters
        .filter(c => c.project)
        .map(c => c.project!)
    )];

    saveSummary({
      type: 'daily',
      periodStart: today,
      periodEnd: today,
      content: memoireText,
      fragmentCount: fragments.length,
      projectsMentioned,
    });

    console.log(JSON.stringify({
      level: 'info',
      event: 'synthesis_sent_and_saved',
      fragmentsCount: fragments.length,
      clustersCount: clusters.length,
      convergencesCount: convergences.length,
      date: today,
    }));

  } catch (err: any) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'synthesis_failed',
      error: err.message,
    }));
  }
}

// ==================== SCHEDULER ====================

let intervalId: ReturnType<typeof setInterval> | null = null;

export function startDailySynthesis() {
  if (intervalId) return;

  console.log(JSON.stringify({
    level: 'info',
    event: 'daily_synthesis_scheduled',
    time: '19:00',
  }));

  intervalId = setInterval(async () => {
    const now = new Date();
    if (now.getHours() === 19 && now.getMinutes() === 0) {
      await generateAndSendSynthesis('nico');
    }
  }, 60 * 1000);
}
