import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import relativeTime from 'dayjs/plugin/relativeTime.js';
import 'dayjs/locale/fr.js';

dayjs.extend(customParseFormat);
dayjs.extend(relativeTime);
dayjs.locale('fr');

export function resolveDate(expression) {
  if (!expression || typeof expression !== 'string') {
    return dayjs().toISOString();
  }
  
  const trimmed = expression.trim().toLowerCase();
  const now = dayjs();
  
  // Format ISO déjà
  if (/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}/i.test(trimmed)) {
    return dayjs(trimmed).toISOString();
  }
  
  // Format français: 15/06/2025 14:30
  if (/^\d{2}\/\d{2}\/\d{4}/.test(trimmed)) {
    return dayjs(trimmed, 'DD/MM/YYYY HH:mm').toISOString();
  }
  
  // Expressions relatives
  if (trimmed === 'maintenant' || trimmed === 'now') {
    return now.toISOString();
  }
  
  if (trimmed === 'demain') {
    return now.add(1, 'day').hour(10).minute(0).toISOString();
  }
  
  if (trimmed === 'aujourd\'hui') {
    return now.hour(10).minute(0).toISOString();
  }
  
  // "dans X minutes/heures/jours"
  const relativeMatch = trimmed.match(/dans (\d+) (minute|minutes|heure|heures|jour|jours)/);
  if (relativeMatch) {
    const amount = parseInt(relativeMatch[1]);
    const unit = relativeMatch[2].startsWith('minute') ? 'minute' : 
                 relativeMatch[2].startsWith('heure') ? 'hour' : 'day';
    return now.add(amount, unit).toISOString();
  }
  
  // Jours de semaine
  const days = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const dayIndex = days.findIndex(d => trimmed.includes(d));
  if (dayIndex !== -1) {
    const targetDay = dayjs().day(dayIndex);
    if (targetDay.isBefore(now, 'day')) {
      targetDay.add(1, 'week');
    }
    return targetDay.hour(10).minute(0).toISOString();
  }
  
  // Essayer de parser avec dayjs
  const parsed = dayjs(trimmed);
  if (parsed.isValid()) {
    return parsed.toISOString();
  }
  
  // Fallback: maintenant + 1 heure
  console.warn(`[DATES] Impossible de parser: "${expression}", fallback à +1h`);
  return now.add(1, 'hour').toISOString();
}

export function formatDate(isoString, format = 'DD/MM/YYYY HH:mm') {
  return dayjs(isoString).format(format);
}

export function addMinutes(isoString, minutes) {
  return dayjs(isoString).add(minutes, 'minute').toISOString();
}
