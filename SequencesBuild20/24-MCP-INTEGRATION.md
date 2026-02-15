# Séquence 24 — MCP INTEGRATION

## Prérequis
- Séquence 23 (COWORK-GATEWAY) complète
- Node.js 18+ (support ESM)
- Accès internet pour les serveurs MCP distants

## Mission
Intégrer des serveurs **Model Context Protocol (MCP)** pour étendre les capacités du dispatcher
sans réécrire des connecteurs personnalisés. MCP standardise l'interface entre LLM et outils externes.

> **Note** : L'intégration MCP est optionnelle et complémentaire. Les connecteurs natifs
> (Airtable, Notion, filesystem, web) restent la priorité. MCP est utile pour des cas non couverts.

## Qu'est-ce que MCP ?

MCP (Model Context Protocol) est un standard d'Anthropic permettant à Claude d'utiliser des
"serveurs" qui exposent des outils, ressources et prompts de manière standardisée.

Architecture :
```
Claude (Host) ←→ MCP Client ←→ MCP Server ←→ Service externe
                                (stdio ou HTTP)
```

## Serveurs MCP recommandés

### Priorité 1 — Immédiatement utiles

| Serveur | Usage | Transport |
|---------|-------|-----------|
| `@modelcontextprotocol/server-filesystem` | Filesystem avancé (si pas séq. 21) | stdio |
| `@modelcontextprotocol/server-brave-search` | Recherche web Brave | stdio |
| `@modelcontextprotocol/server-fetch` | Fetch URL avec JS rendering | stdio |
| `@modelcontextprotocol/server-sequential-thinking` | Décomposition de problèmes complexes | stdio |

### Priorité 2 — Utiles pour cowork avancé

| Serveur | Usage | Transport |
|---------|-------|-----------|
| `@modelcontextprotocol/server-github` | Lire/écrire des repos GitHub | stdio |
| `mcp-google-calendar` | Google Calendar réel (remplace mock) | stdio |
| `mcp-gmail` | Gmail réel (remplace mock) | stdio |

### Priorité 3 — Futurs

| Serveur | Usage |
|---------|-------|
| `mcp-puppeteer` | Crawling pages JS |
| `mcp-slack` | Messages Slack |
| `mcp-postgres` | Accès base de données |

## Architecture d'intégration dans le dispatcher

### Option A : MCP via stdio (recommandée pour démarrer)

Le dispatcher lance des sous-processus MCP et communique via stdin/stdout.

```
dispatcher-mental (process)
  ├── MCP Client → spawn("npx @mcp/server-brave-search") via stdio
  ├── MCP Client → spawn("npx @mcp/server-filesystem") via stdio
  └── MCP Client → spawn("npx @mcp/server-sequential-thinking") via stdio
```

### Option B : MCP via SSE/HTTP (pour serveurs partagés)

Pour des serveurs MCP déployés sur un serveur distant (ex: MCP pour Gmail commun à plusieurs instances).

## Implémentation — src/mcp/client.ts

```typescript
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

interface MCPServer {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

const MCP_SERVERS: MCPServer[] = [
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

class MCPClientPool {
  private clients = new Map<string, Client>();

  async getClient(serverName: string): Promise<Client> {
    if (this.clients.has(serverName)) {
      return this.clients.get(serverName)!;
    }

    const serverConfig = MCP_SERVERS.find(s => s.name === serverName);
    if (!serverConfig) throw new Error(`Serveur MCP inconnu: ${serverName}`);

    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args,
      env: { ...process.env, ...serverConfig.env }
    });

    const client = new Client({ name: 'dispatcher-mental', version: '2.0.0' }, {
      capabilities: { tools: {} }
    });

    await client.connect(transport);
    this.clients.set(serverName, client);
    return client;
  }

  async callTool(serverName: string, toolName: string, args: any): Promise<any> {
    const client = await this.getClient(serverName);
    const result = await client.callTool({ name: toolName, arguments: args });
    return result.content;
  }

  async closeAll(): Promise<void> {
    for (const [name, client] of this.clients) {
      await client.close();
    }
    this.clients.clear();
  }
}

export const mcpPool = new MCPClientPool();
```

## Intégration dans le cowork executor

```typescript
// Dans cowork-executor.ts — exécution d'un tool MCP
async function executeCoworkTool(toolName: string, input: any): Promise<any> {
  // Tools natifs d'abord
  if (nativeTools.includes(toolName)) {
    return executeNativeTool(toolName, input);
  }

  // Fallback vers MCP
  const mcpMapping: Record<string, { server: string; tool: string }> = {
    'mcp_search_web':          { server: 'brave-search',         tool: 'brave_web_search' },
    'mcp_sequential_thinking': { server: 'sequential-thinking',  tool: 'sequentialthinking' }
  };

  const mapping = mcpMapping[toolName];
  if (mapping) {
    return mcpPool.callTool(mapping.server, mapping.tool, input);
  }

  throw new Error(`Tool inconnu: ${toolName}`);
}
```

## Installation des packages MCP

```bash
# Dans le projet
npm install @modelcontextprotocol/sdk

# Les serveurs MCP sont exécutés via npx (pas d'installation locale nécessaire)
# Optionnel : pré-installer pour éviter les délais
npm install -g @modelcontextprotocol/server-brave-search
npm install -g @modelcontextprotocol/server-sequential-thinking
```

## Ajout dans Dockerfile

```dockerfile
# Pré-installer les serveurs MCP pour éviter le téléchargement à chaud
RUN npm install -g \
    @modelcontextprotocol/server-brave-search \
    @modelcontextprotocol/server-sequential-thinking
```

## Configuration Claude Code (usage local)

Pour utiliser MCP dans Claude Code (développement) :

```json
// ~/.claude/claude_desktop_config.json ou .mcp.json dans le projet
{
  "mcpServers": {
    "brave-search": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-brave-search"],
      "env": { "BRAVE_API_KEY": "BSA..." }
    },
    "filesystem": {
      "command": "npx",
      "args": [
        "-y", "@modelcontextprotocol/server-filesystem",
        "/home/dev/projets/workflow2.0/data/workspace",
        "/home/dev/projets/workflow2.0/data/exports"
      ]
    },
    "sequential-thinking": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-sequential-thinking"]
    }
  }
}
```

## Cas d'usage concrets

### 1. Remplacement du mock Gmail → MCP Gmail

```bash
# Activer le serveur MCP Gmail OAuth
# MCP gère le flow OAuth + refresh token automatiquement
# Plus besoin de coder le connecteur Gmail/Outlook soi-même
```

### 2. Google Calendar réel via MCP

```bash
# mcp-google-calendar remplace le mock create_event/get_events
# OAuth géré par le serveur MCP
```

### 3. Recherche web améliorée

```bash
# Si Brave Search native (séq. 22) insuffisante :
# → mcp-server-brave-search gère la pagination, les images, les news
```

## Roadmap MCP pour le dispatcher

| Phase | Serveurs MCP | Remplace |
|-------|-------------|---------|
| **Court terme** | brave-search, sequential-thinking | rien (extension) |
| **Moyen terme** | google-calendar, gmail | mocks Outlook/Google |
| **Long terme** | github, postgres, slack | intégrations futures |

## Test de validation

```bash
# Test 1 : MCP client se connecte
node -e "
const { mcpPool } = require('./dist/mcp/client.js');
mcpPool.callTool('sequential-thinking', 'sequentialthinking', {
  thought: 'Test de connexion',
  nextThoughtNeeded: false,
  thoughtNumber: 1,
  totalThoughts: 1
}).then(r => console.log('MCP OK:', JSON.stringify(r).substring(0, 100)));
"

# Test 2 : Via cowork
curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer $COWORK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Utilise le sequential thinking pour planifier comment je vais organiser la commande Pomona de la semaine",
    "from": "nico"
  }'
```

## Ce que la séquence suivante attend
- `mcpPool` instancié et opérationnel
- Au moins `brave-search` et `sequential-thinking` connectés
- Cowork executor sait router vers MCP si le tool commence par `mcp_`
- Dockerfile mis à jour avec les packages MCP pré-installés
