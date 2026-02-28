/**
 * MCP Client — Intégration Model Context Protocol
 * Gère les connexions aux serveurs MCP (brave-search, sequential-thinking, etc.)
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

interface MCPServerConfig {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

// Configuration des serveurs MCP
const MCP_SERVERS: MCPServerConfig[] = [
  {
    name: 'brave-search',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-brave-search'],
    env: { BRAVE_API_KEY: process.env.BRAVE_SEARCH_API_KEY || '' }
  },
  {
    name: 'sequential-thinking',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking']
  }
];

/**
 * Pool de clients MCP — gère les connexions persistentes
 */
class MCPClientPool {
  private clients = new Map<string, Client>();
  private connecting = new Map<string, Promise<Client>>();

  /**
   * Obtient ou crée un client MCP pour un serveur donné
   */
  async getClient(serverName: string): Promise<Client> {
    // Retourner le client existant si déjà connecté
    if (this.clients.has(serverName)) {
      return this.clients.get(serverName)!;
    }

    // Éviter les connexions multiples concurrentes
    if (this.connecting.has(serverName)) {
      return this.connecting.get(serverName)!;
    }

    const connectPromise = this.connect(serverName);
    this.connecting.set(serverName, connectPromise);

    try {
      const client = await connectPromise;
      this.clients.set(serverName, client);
      return client;
    } finally {
      this.connecting.delete(serverName);
    }
  }

  /**
   * Établit une connexion à un serveur MCP
   */
  private async connect(serverName: string): Promise<Client> {
    const serverConfig = MCP_SERVERS.find(s => s.name === serverName);
    if (!serverConfig) {
      throw new Error(`Serveur MCP inconnu: ${serverName}. Disponibles: ${MCP_SERVERS.map(s => s.name).join(', ')}`);
    }

    console.log(`[MCP] Connexion au serveur: ${serverName}`);

    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args,
      env: { ...process.env, ...serverConfig.env }
    });

    const client = new Client(
      { name: 'dispatcher-mental', version: '2.0.0' },
      { capabilities: {} }
    );

    await client.connect(transport);
    console.log(`[MCP] Connecté: ${serverName}`);

    return client;
  }

  /**
   * Appelle un tool sur un serveur MCP
   */
  async callTool(serverName: string, toolName: string, args: any): Promise<any> {
    const client = await this.getClient(serverName);
    
    console.log(`[MCP] Appel tool: ${serverName}/${toolName}`, JSON.stringify(args).substring(0, 100));
    
    const result = await client.callTool({ name: toolName, arguments: args });
    return result.content;
  }

  /**
   * Liste les tools disponibles sur un serveur
   */
  async listTools(serverName: string): Promise<any[]> {
    const client = await this.getClient(serverName);
    const tools = await client.listTools();
    return tools.tools || [];
  }

  /**
   * Ferme toutes les connexions MCP
   */
  async closeAll(): Promise<void> {
    console.log(`[MCP] Fermeture de ${this.clients.size} connexions`);
    
    for (const [name, client] of this.clients) {
      try {
        await client.close();
        console.log(`[MCP] Déconnecté: ${name}`);
      } catch (err: any) {
        console.warn(`[MCP] Erreur fermeture ${name}:`, err.message);
      }
    }
    
    this.clients.clear();
  }

  /**
   * Vérifie si un serveur est configuré
   */
  isServerConfigured(serverName: string): boolean {
    return MCP_SERVERS.some(s => s.name === serverName);
  }

  /**
   * Liste tous les serveurs configurés
   */
  getConfiguredServers(): string[] {
    return MCP_SERVERS.map(s => s.name);
  }
}

// Export singleton
export const mcpPool = new MCPClientPool();

// Mapping toolName → {server, tool}
export const MCP_TOOL_MAPPING: Record<string, { server: string; tool: string }> = {
  'mcp_search_web': { server: 'brave-search', tool: 'brave_web_search' },
  'mcp_sequential_thinking': { server: 'sequential-thinking', tool: 'sequentialthinking' }
};

/**
 * Vérifie si un tool est un tool MCP
 */
export function isMCPTool(toolName: string): boolean {
  return toolName.startsWith('mcp_') && MCP_TOOL_MAPPING[toolName] !== undefined;
}

/**
 * Exécute un tool MCP
 */
export async function executeMCPTool(toolName: string, input: any): Promise<any> {
  const mapping = MCP_TOOL_MAPPING[toolName];
  if (!mapping) {
    throw new Error(`Tool MCP non trouvé: ${toolName}`);
  }

  return await mcpPool.callTool(mapping.server, mapping.tool, input);
}
