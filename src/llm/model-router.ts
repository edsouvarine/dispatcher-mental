import { CONFIG } from '../config/index.js';

export interface ModelSelection {
  model: string;
  taskType: string;
  reason: string;
}

// Haiku uniquement pour les commandes triviales et sans ambiguïté
const TRIVIAL_PATTERNS = [
  /^(oui|non|ok|vu|👍|merci|d'accord|parfait|continue|stop|annule)$/i,
  /^(quelle heure|quelle date|c'est quoi|c'est quand)$/i,
];

/**
 * Sélectionne le modèle optimal.
 * Sonnet par défaut — Haiku uniquement pour commandes triviales à 1-2 mots.
 * Opus réservé au mode cowork (géré en amont).
 */
export function selectModel(message: string, recentFragmentCount: number): ModelSelection {
  const trimmed = message.trim();

  // Haiku pour commandes triviales courtes (< 15 chars, pattern simple)
  if (trimmed.length < 15 && TRIVIAL_PATTERNS.some(p => p.test(trimmed))) {
    return {
      model: 'claude-haiku-4-5-20251001',
      taskType: 'trivial',
      reason: `Commande triviale → Haiku`,
    };
  }

  // Sonnet pour tout le reste
  const taskType = trimmed.length > 300 ? 'long_message'
    : /mail|email|brouillon|écrire à|répondre/i.test(trimmed) ? 'draft_email'
    : /analyse|synthèse|résumé|plan|stratégie|compare/i.test(trimmed) ? 'complex_task'
    : 'dispatch';

  return {
    model: CONFIG.dispatcherModel,
    taskType,
    reason: `Tâche standard → Sonnet`,
  };
}
