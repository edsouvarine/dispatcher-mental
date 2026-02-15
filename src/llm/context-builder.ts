import { getRecentFragments, getAllFragmentsToday } from '../db/fragments.js';
import { getActiveProjects } from '../db/projects.js';
import { getPendingRemindersForUser } from '../db/reminders.js';
import { getSummaries } from '../db/summaries.js';

export function buildContext(userId) {
  const fragments = getRecentFragments(userId, 15);
  const projects = getActiveProjects();
  const reminders = getPendingRemindersForUser(userId);
  
  // NOUVEAU : mémoire multi-échelles
  const weeklySummaries = getSummaries('weekly', 4);  // 4 dernières semaines
  const monthlySummaries = getSummaries('monthly', 2); // 2 derniers mois
  
  // Extraire les projets mentionnés récemment
  const recentProjects = [...new Set(
    fragments
      .filter(f => f.linked_project)
      .map(f => f.linked_project)
  )];
  
  return `
## Contexte actuel
Date et heure : ${new Date().toISOString()}

### Mémoire long terme (mois)
${monthlySummaries.length > 0
  ? monthlySummaries.map(s =>
    `**${s.period_start} → ${s.period_end}** (${s.fragment_count} messages)\n${s.content.substring(0, 300)}...`
  ).join('\n\n')
  : '_Pas encore de mémoire mensuelle._'}

### Mémoire moyen terme (semaines)
${weeklySummaries.length > 0
  ? weeklySummaries.map(s =>
    `**Semaine ${s.period_start}** (${s.fragment_count} msg) : ${s.content.substring(0, 150)}...`
  ).join('\n')
  : '_Pas encore de mémoire hebdomadaire._'}

### Dernières interactions (24h)
${fragments.reverse().map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  const actionSummary = actions.map(a => `${a.tool}(${JSON.stringify(a.params).substring(0, 80)})`).join(', ');
  return `- [${f.created_at}] "${f.message_text}" → ${actionSummary || 'aucune action'}${f.linked_project ? ` [Projet: ${f.linked_project}]` : ''}`;
}).join('\n') || 'Aucune interaction récente.'}

### Projets actifs
${projects.map(p => `- ${p.name} (${p.domain}) : ${p.description}`).join('\n') || 'Aucun projet actif.'}

### Projets mentionnés récemment
${recentProjects.join(', ') || 'Aucun'}

### Rappels en attente
${reminders.map(r => `- ${r.message} (prévu : ${r.trigger_at})`).join('\n') || 'Aucun'}

### Bases Notion disponibles (perso)
inbox, journal, idees, lectures, objectifs, courses, sante
→ Utilise search_notion si le message fait référence à du contenu perso passé
`;
}

export function buildSynthesisContext(userId) {
  const fragments = getAllFragmentsToday(userId);
  const reminders = getPendingRemindersForUser(userId);
  const projects = getActiveProjects();
  
  return {
    fragments,
    reminders,
    projects,
    stats: {
      totalMessages: fragments.length,
      proCount: fragments.filter(f => f.domain === 'pro').length,
      persoCount: fragments.filter(f => f.domain === 'perso').length
    }
  };
}
