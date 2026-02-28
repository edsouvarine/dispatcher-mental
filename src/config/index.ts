import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';

dotenvConfig();

const envSchema = z.object({
  // LLM
  DISPATCHER_MODEL: z.string().default('claude-haiku-4-5-20251001'),
  REDACTION_MODEL: z.string().default('claude-sonnet-4-5-20250929'),
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY requise'),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN requis'),
  TELEGRAM_CHAT_ID: z.string().min(1, 'TELEGRAM_CHAT_ID requis'),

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
};

export type Config = z.infer<typeof envSchema>;
