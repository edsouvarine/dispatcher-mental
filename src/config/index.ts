import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';

dotenvConfig();

const envSchema = z.object({
  // LLM
  LLM_PROVIDER: z.enum(['anthropic', 'kimi']).default('anthropic'),
  DISPATCHER_MODEL: z.string().default('claude-haiku-4-5-20251001'),
  REDACTION_MODEL: z.string().default('claude-sonnet-4-5-20250929'),
  ANTHROPIC_API_KEY: z.string().optional(),
  KIMI_API_KEY: z.string().optional(),
  KIMI_BASE_URL: z.string().default('https://api.moonshot.ai/v1'),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN requis'),
  TELEGRAM_CHAT_ID: z.string().min(1, 'TELEGRAM_CHAT_ID requis'),
  SANDBOX_CHAT_ID: z.string().optional(), // Chat dédié sandbox (fallback: TELEGRAM_CHAT_ID)

  // Airtable
  AIRTABLE_API_KEY: z.string().min(1, 'AIRTABLE_API_KEY requise'),
  AIRTABLE_BASE_ID: z.string().min(1, 'AIRTABLE_BASE_ID requis'),

  // Notion
  NOTION_API_KEY: z.string().optional(),
  NOTION_DB_INBOX: z.string().optional(),
  NOTION_DB_TODO: z.string().optional(),
  NOTION_DB_IDEES: z.string().optional(),
  NOTION_DB_LECTURES: z.string().optional(),
  NOTION_DB_OBJECTIFS: z.string().optional(),
  NOTION_DB_COURSES: z.string().optional(),
  NOTION_DB_SANTE: z.string().optional(),
  // Page parent pour les nouvelles pages projets (défaut: INBOX)
  NOTION_PROJECTS_PARENT_ID: z.string().optional(),

  // Google
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),

  // Web Search (optionnel - séquence 19)
  BRAVE_SEARCH_API_KEY: z.string().optional(),

  // App
  PORT: z.string().default('3100'),
  DATA_DIR: z.string().default('/app/data'),
  NODE_ENV: z.enum(['development', 'production']).default('development'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Erreur de configuration:');
  console.error(parsed.error.format());
  process.exit(1);
}

const rawConfig = {
  ...parsed.data,
  PORT: parseInt(parsed.data.PORT, 10),
};

// Alias pour rétro-compatibilité avec les anciens noms camelCase
export const CONFIG = {
  ...rawConfig,
  // Alias Airtable
  get airtableApiKey() { return rawConfig.AIRTABLE_API_KEY; },
  get airtableBaseId() { return rawConfig.AIRTABLE_BASE_ID; },
  // Alias Notion
  get notionApiKey() { return rawConfig.NOTION_API_KEY; },
  get notionDatabases() {
    return {
      inbox: rawConfig.NOTION_DB_INBOX,
      todo: rawConfig.NOTION_DB_TODO,
      idees: rawConfig.NOTION_DB_IDEES,
      lectures: rawConfig.NOTION_DB_LECTURES,
      objectifs: rawConfig.NOTION_DB_OBJECTIFS,
      courses: rawConfig.NOTION_DB_COURSES,
      sante: rawConfig.NOTION_DB_SANTE,
    };
  },
  // Alias Google
  get googleClientId() { return rawConfig.GOOGLE_CLIENT_ID; },
  get googleClientSecret() { return rawConfig.GOOGLE_CLIENT_SECRET; },
  get googleRefreshToken() { return rawConfig.GOOGLE_REFRESH_TOKEN; },
  // Alias Web Search
  get braveSearchApiKey() { return rawConfig.BRAVE_SEARCH_API_KEY; },
  // Alias supplémentaires
  get dataDir() { return rawConfig.DATA_DIR; },
  get anthropicApiKey() { return rawConfig.ANTHROPIC_API_KEY; },
  get dispatcherModel() { return rawConfig.DISPATCHER_MODEL; },
  get redactionModel() { return rawConfig.REDACTION_MODEL; },
  get telegramBotToken() { return rawConfig.TELEGRAM_BOT_TOKEN; },
  get telegramChatId() { return rawConfig.TELEGRAM_CHAT_ID; },
  get sandboxChatId() { return rawConfig.SANDBOX_CHAT_ID || rawConfig.TELEGRAM_CHAT_ID; },
  get llmProvider() { return rawConfig.LLM_PROVIDER; },
  get kimiApiKey() { return rawConfig.KIMI_API_KEY; },
  get kimiBaseUrl() { return rawConfig.KIMI_BASE_URL; },

  // Limites contextuelles selon le modèle
  // moonshot-v1-8k est le seul modèle à fenêtre réduite — on économise les tokens
  // kimi-k2.5 et Claude ont des fenêtres larges (128k+) → on ouvre les vannes
  get isSmallContextModel() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k';
  },
  get contextMaxFragments() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k' ? 8 : 15;
  },
  get contextMaxToolResultChars() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k' ? 2500 : 50000;
  },
  get contextMaxMessageChars() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k' ? 120 : 500;
  },
  get contextMaxTasksRead() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k' ? 8 : 15;
  },
  get contextMaxTaskContenu() {
    return rawConfig.DISPATCHER_MODEL === 'moonshot-v1-8k' ? 80 : 200;
  },
  // Max output tokens : kimi-k2.5 supporte 32k, Claude/moonshot-v1-8k → 8192
  get agenticMaxOutputTokens() {
    if (rawConfig.DISPATCHER_MODEL === 'kimi-k2.5') return 32000;
    return 8192;
  },
};

export type Config = z.infer<typeof envSchema>;
