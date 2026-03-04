import { CONFIG } from '../config/index.js';

export interface ModelSelection {
  model: string;
  taskType: string;
  reason: string;
}

/**
 * Retourne le modèle configuré pour toutes les tâches.
 * Actuellement kimi-k2.5 (CONFIG.dispatcherModel).
 */
export function selectModel(_message: string, _recentFragmentCount: number): ModelSelection {
  return {
    model: CONFIG.dispatcherModel,
    taskType: 'dispatch',
    reason: `Modèle dispatcher configuré : ${CONFIG.dispatcherModel}`,
  };
}
