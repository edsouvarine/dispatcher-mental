import { getDailySummariesForWeek, getDailySummariesForMonth, saveSummary } from '../db/summaries.js';
import { callLLM } from '../llm/client.js';
import dayjs from 'dayjs';

let isRunning = false;

export function startMemoryCompressor() {
  // Vérifier toutes les minutes si c'est le moment de compresser
  setInterval(async () => {
    if (isRunning) return;
    
    const now = dayjs();

    // Compression hebdomadaire : lundi à 6h00
    if (now.day() === 1 && now.hour() === 6 && now.minute() === 0) {
      isRunning = true;
      await compressWeekly();
      isRunning = false;
    }

    // Compression mensuelle : 1er du mois à 6h05
    if (now.date() === 1 && now.hour() === 6 && now.minute() === 5) {
      isRunning = true;
      await compressMonthly();
      isRunning = false;
    }
  }, 60 * 1000);

  console.log('[CRON] Memory compressor started (weekly Mon 6:00, monthly 1st 6:05)');
}

async function compressWeekly() {
  try {
    // Semaine précédente : lundi à dimanche
    const weekStart = dayjs().subtract(7, 'day').startOf('week').add(1, 'day').format('YYYY-MM-DD');
    const weekEnd = dayjs().subtract(1, 'day').format('YYYY-MM-DD');

    const dailySummaries = getDailySummariesForWeek(weekStart);
    if (dailySummaries.length === 0) {
      console.log('[COMPRESSOR] No daily summaries for last week, skipping');
      return;
    }

    const totalFragments = dailySummaries.reduce((sum, s) => sum + s.fragment_count, 0);
    const allProjects = [...new Set(
      dailySummaries.flatMap(s => {
        try { return JSON.parse(s.projects_mentioned || '[]'); }
        catch { return []; }
      })
    )];

    const prompt = `Compresse ces résumés quotidiens en UN résumé hebdomadaire de 200 mots maximum.
Garde : les décisions clés, les projets avancés, les sujets en attente, les patterns récurrents.
Supprime : les détails opérationnels quotidiens, les doublons.

Semaine du ${weekStart} au ${weekEnd} (${totalFragments} messages, ${dailySummaries.length} jours actifs) :

${dailySummaries.map(s => `### ${s.period_start}\n${s.content}`).join('\n\n')}

Réponds uniquement avec le résumé, sans titre ni formatage.`;

    const response = await callLLM(prompt, '', {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 400,
      tools: [],
      systemPrompt: 'Tu compresses des résumés quotidiens en résumé hebdomadaire factuel et concis.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      saveSummary({
        type: 'weekly',
        periodStart: weekStart,
        periodEnd: weekEnd,
        content: textBlock.text.trim(),
        fragmentCount: totalFragments,
        projectsMentioned: allProjects
      });
      console.log(`[COMPRESSOR] Weekly summary saved: ${weekStart} → ${weekEnd}`);
    }
  } catch (err) {
    console.error('[COMPRESSOR] Weekly compression failed:', err.message);
  }
}

async function compressMonthly() {
  try {
    // Mois précédent
    const lastMonth = dayjs().subtract(1, 'month');
    const year = lastMonth.year();
    const month = lastMonth.month() + 1;
    const monthStart = lastMonth.startOf('month').format('YYYY-MM-DD');
    const monthEnd = lastMonth.endOf('month').format('YYYY-MM-DD');

    const dailySummaries = getDailySummariesForMonth(year, month);
    if (dailySummaries.length === 0) {
      console.log('[COMPRESSOR] No daily summaries for last month, skipping');
      return;
    }

    const totalFragments = dailySummaries.reduce((sum, s) => sum + s.fragment_count, 0);
    const allProjects = [...new Set(
      dailySummaries.flatMap(s => {
        try { return JSON.parse(s.projects_mentioned || '[]'); }
        catch { return []; }
      })
    )];

    const prompt = `Compresse ces résumés quotidiens en UN résumé mensuel de 300 mots maximum.
Garde : les tendances du mois, les projets majeurs et leur avancement, les décisions structurantes,
les problèmes récurrents, les patterns (ex: "commande Pomona chaque mardi").
Supprime : les détails opérationnels, les événements ponctuels sans suite.

Mois de ${lastMonth.format('MMMM YYYY')} (${totalFragments} messages, ${dailySummaries.length} jours actifs) :

${dailySummaries.map(s => `### ${s.period_start}\n${s.content}`).join('\n\n')}

Réponds uniquement avec le résumé, sans titre ni formatage.`;

    const response = await callLLM(prompt, '', {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 500,
      tools: [],
      systemPrompt: 'Tu compresses des résumés quotidiens en résumé mensuel stratégique et concis.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      saveSummary({
        type: 'monthly',
        periodStart: monthStart,
        periodEnd: monthEnd,
        content: textBlock.text.trim(),
        fragmentCount: totalFragments,
        projectsMentioned: allProjects
      });
      console.log(`[COMPRESSOR] Monthly summary saved: ${monthStart} → ${monthEnd}`);
    }
  } catch (err) {
    console.error('[COMPRESSOR] Monthly compression failed:', err.message);
  }
}

// Fonction pour forcer la compression (pour tests)
export async function forceCompressWeekly(): Promise<boolean> {
  await compressWeekly();
  return true;
}

export async function forceCompressMonthly(): Promise<boolean> {
  await compressMonthly();
  return true;
}
