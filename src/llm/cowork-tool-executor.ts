/**
 * Cowork Tool Executor — Exécution des tools en mode Cowork
 * Gère les tools natifs + tools MCP (Model Context Protocol)
 */

import { executeSingleTool } from './executor.js';
import { isMCPTool, executeMCPTool } from '../mcp/client.js';

// Liste des tools natifs disponibles
const NATIVE_TOOLS = [
  'create_task',
  'create_event',
  'draft_email',
  'save_note',
  'link_to_project',
  'ask_clarification',
  'set_reminder',
  'create_project',
  'add_to_notion',
  'search_notion',
  'read_tasks',
  'update_task',
  'archive_item',
  'update_task_status',
  'execute_script',
  'read_emails',
  'search_emails',
  'read_calendar',
  // Tools filesystem
  'list_files',
  'read_file',
  'write_file'
];

/**
 * Exécute un tool en mode Cowork
 * Supporte : tools natifs, tools filesystem, et tools MCP
 */
export async function executeCoworkTool(toolName: string, input: any): Promise<any> {
  console.log(`[COWORK-TOOL] Executing: ${toolName}`, JSON.stringify(input).substring(0, 200));

  // ===== TOOLS NATIFS (délégués à l'executor standard) =====
  if (NATIVE_TOOLS.includes(toolName)) {
    // Pour les tools standards, on utilise executeSingleTool
    // Note: executeSingleTool attend un userId, on utilise 'cowork' par défaut
    return await executeSingleTool(toolName, input, 'cowork');
  }

  // ===== TOOLS MCP =====
  if (isMCPTool(toolName)) {
    try {
      const result = await executeMCPTool(toolName, input);
      return { success: true, mcp: true, result };
    } catch (err: any) {
      console.error(`[MCP] Erreur exécution ${toolName}:`, err.message);
      return { success: false, error: err.message, mcp: true };
    }
  }

  throw new Error(`Tool inconnu en mode cowork: ${toolName}`);
}

/**
 * Vérifie si un tool est disponible en mode cowork
 */
export function isCoworkToolAvailable(toolName: string): boolean {
  if (NATIVE_TOOLS.includes(toolName)) return true;
  if (isMCPTool(toolName)) return true;
  return false;
}

/**
 * Liste tous les tools disponibles en mode cowork
 */
export function listCoworkTools(): { native: string[]; mcp: string[] } {
  return {
    native: NATIVE_TOOLS,
    mcp: Object.keys(isMCPTool).filter(k => k.startsWith('mcp_'))
  };
}
