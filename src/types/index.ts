// Domaine d'action : pro ou perso
export type Domain = 'pro' | 'perso';

// État de traitement d'un message
export type MessageStatus = 'pending' | 'processing' | 'completed' | 'error';

// Tool appelable par le LLM
export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// Résultat d'un tool
export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

// Message entrant (de Telegram via n8n)
export interface IncomingMessage {
  id: string;
  text: string;
  from: string;
  timestamp: number;
  domain?: Domain;
  metadata?: Record<string, unknown>;
}

// Contexte utilisateur stocké
export interface UserContext {
  userId: string;
  recentMessages: Array<{
    id: string;
    text: string;
    timestamp: number;
  }>;
  preferences: Record<string, unknown>;
  updatedAt: number;
}

// Réponse du dispatcher
export interface DispatcherResponse {
  messageId: string;
  actions: Array<{
    tool: string;
    result: ToolResult;
  }>;
  response: string;
  timestamp: number;
}
