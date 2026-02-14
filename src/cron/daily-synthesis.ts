import { buildSynthesisContext } from '../llm/context-builder.js';
import { callLLM } from '../llm/client.js';
import { sendTelegramMessage } from '../telegram/sender.js';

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
      maxTokens: 512,
      tools: [],
      systemPrompt: 'Tu génères des résumés quotidiens concis pour Telegram. Utilise le formatage Markdown.'
    });
    
    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      const header = `📊 *Résumé du ${new Date().toLocaleDateString('fr-FR')}*\n\n`;
      await sendTelegramMessage(header + textBlock.text);
      
      console.log(JSON.stringify({
        level: 'info',
        event: 'synthesis_sent',
        fragmentsCount: fragments.length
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
  
  return `Génère un résumé concis de la journée au format Telegram.

STATISTIQUES:
- Messages traités: ${stats.totalMessages} (${stats.proCount} pro, ${stats.persoCount} perso)

ACTIONS DU JOUR:
${actionsSummary}

RAPPELS EN ATTENTE:
${reminders.map(r => `- ${r.message} (${r.trigger_at})`).join('\n') || 'Aucun'}

PROJETS ACTIFS:
${projects.map(p => `- ${p.name}`).join('\n')}

FORMAT ATTENDU:
✅ X tâches créées
📅 X événements planifiés
📧 X brouillons mail
⏰ X rappels programmés

💡 Suggestions (si pertinent):
- [projet sans activité depuis X jours]
- [tâches sans deadline]

Max 10 lignes. Ton encourageant.`;
}
