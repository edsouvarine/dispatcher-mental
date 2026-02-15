import { buildSynthesisContext } from '../llm/context-builder.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';
import { saveSummary } from '../db/summaries.js';

let intervalId = null;

export function startDailySynthesis() {
  if (intervalId) return;
  
  console.log(JSON.stringify({
    level: 'info',
    event: 'daily_synthesis_scheduled',
    time: '19:00'
  }));
  
  intervalId = setInterval(async () => {
    const now = new Date();
    // Déclencher à 19h00
    if (now.getHours() === 19 && now.getMinutes() === 0) {
      await generateAndSendSynthesis('nico');
    }
  }, 60 * 1000); // check toutes les minutes
}

export async function generateAndSendSynthesis(userId) {
  try {
    const { fragments, reminders, projects, stats } = buildSynthesisContext(userId);
    
    if (fragments.length === 0) {
      console.log(JSON.stringify({
        level: 'info',
        event: 'synthesis_skipped',
        reason: 'no_activity'
      }));
      return;
    }
    
    const prompt = buildSynthesisPrompt(fragments, reminders, projects, stats);
    
    const response = await callLLM(prompt, '', {
      model: 'claude-3-haiku-20240307',
      maxTokens: 800,
      tools: [],
      systemPrompt: 'Tu génères des résumés quotidiens avec deux formats distincts. Respecte strictement le format demandé.'
    });
    
    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      const text = textBlock.text;
      
      // Extraire les deux sections
      const telegramMatch = text.match(/---TELEGRAM---\s*([\s\S]*?)(?=---MEMOIRE---|$)/);
      const memoireMatch = text.match(/---MEMOIRE---\s*([\s\S]*?)$/);
      
      const telegramText = telegramMatch ? telegramMatch[1].trim() : text;
      const memoireText = memoireMatch ? memoireMatch[1].trim() : text;
      
      // 1. Envoyer sur Telegram
      const header = `📊 *Résumé du ${new Date().toLocaleDateString('fr-FR')}*\n\n`;
      await sendTelegramMessage(header + telegramText);
      
      // 2. Sauvegarder en base pour la mémoire long terme
      const today = new Date().toISOString().split('T')[0];
      const projectsMentioned = [...new Set(
        fragments
          .filter(f => f.linked_project)
          .map(f => f.linked_project)
      )] as string[];
      
      saveSummary({
        type: 'daily',
        periodStart: today,
        periodEnd: today,
        content: memoireText,
        fragmentCount: fragments.length,
        projectsMentioned
      });
      
      console.log(JSON.stringify({
        level: 'info',
        event: 'synthesis_sent_and_saved',
        fragmentsCount: fragments.length,
        date: today
      }));
    }
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'synthesis_failed',
      error: err.message
    }));
  }
}

function buildSynthesisPrompt(fragments, reminders, projects, stats) {
  const actionsSummary = fragments.map(f => {
    const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
    return `- "${f.message_text}" → ${actions.map(a => a.tool).join(', ') || 'aucune action'}`;
  }).join('\n');
  
  return `Génère un résumé de la journée en DEUX FORMATS distincts :

FORMAT 1 — TELEGRAM (envoyé à l'utilisateur) :
Style concis, emojis, formatage Markdown.
Max 10 lignes.

FORMAT 2 — MÉMOIRE (stocké en base, max 300 mots) :
Paragraphe factuel sans emojis ni formatage.
Résume : actions principales, projets touchés, décisions prises, sujets en attente.
Ce résumé sera relu par le LLM dans les jours suivants pour se souvenir.

STATISTIQUES:
- Messages traités: ${stats.totalMessages} (${stats.proCount} pro, ${stats.persoCount} perso)

ACTIONS DU JOUR:
${actionsSummary}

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
