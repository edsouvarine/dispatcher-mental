import Database from 'better-sqlite3';
import { CONFIG } from '../config/index.js';
import path from 'path';

let db = null;

export function initDatabase() {
  if (db) return db;
  
  const dbPath = path.join(CONFIG.dataDir, 'dispatcher.db');
  
  db = new Database(dbPath);
  
  // Activer les clés étrangères
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  
  // Créer les tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS fragments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      message_text TEXT NOT NULL,
      parsed_intent TEXT,
      actions_taken TEXT,
      domain TEXT CHECK(domain IN ('pro','perso','ambiguous')),
      linked_project TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      domain TEXT CHECK(domain IN ('pro','perso')),
      status TEXT DEFAULT 'actif',
      description TEXT,
      keywords TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      message TEXT NOT NULL,
      trigger_at DATETIME NOT NULL,
      context TEXT,
      fragment_id INTEGER REFERENCES fragments(id),
      sent BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE INDEX IF NOT EXISTS idx_fragments_recent ON fragments(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_fragments_project ON fragments(linked_project);
    CREATE INDEX IF NOT EXISTS idx_reminders_pending ON reminders(trigger_at) WHERE sent = FALSE;
    
    CREATE TABLE IF NOT EXISTS scripts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      language TEXT CHECK(language IN ('python','javascript')),
      code TEXT NOT NULL,
      description TEXT,
      last_run DATETIME,
      run_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE INDEX IF NOT EXISTS idx_scripts_name ON scripts(name);
    
    CREATE TABLE IF NOT EXISTS summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('daily', 'weekly', 'monthly')),
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      content TEXT NOT NULL,
      fragment_count INTEGER DEFAULT 0,
      projects_mentioned TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(type, period_start)
    );
    
    CREATE INDEX IF NOT EXISTS idx_summaries_type_date ON summaries(type, period_start DESC);
    
    CREATE TABLE IF NOT EXISTS heartbeat_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alert_type TEXT NOT NULL,
      alert_key TEXT NOT NULL,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(alert_type, alert_key)
    );
    
    CREATE INDEX IF NOT EXISTS idx_heartbeat_recent ON heartbeat_log(sent_at DESC);

    CREATE TABLE IF NOT EXISTS pending_clarifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      question TEXT NOT NULL,
      options TEXT,
      fragment_id INTEGER REFERENCES fragments(id),
      resolved_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_clarif_pending ON pending_clarifications(user_id, resolved_at)
      WHERE resolved_at IS NULL;

    CREATE TABLE IF NOT EXISTS sandbox_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      status TEXT CHECK(status IN ('paused','completed','stopped')) DEFAULT 'paused',
      messages_json TEXT NOT NULL,
      partial_response_json TEXT NOT NULL,
      all_actions_json TEXT NOT NULL,
      model TEXT NOT NULL,
      task_type TEXT NOT NULL,
      turns_done INTEGER NOT NULL,
      total_output_tokens INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sandbox_sessions_user ON sandbox_sessions(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS todo_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_message_id INTEGER NOT NULL UNIQUE,
      task_ids_json TEXT NOT NULL,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS twa_tokens (
      id TEXT PRIMARY KEY,
      sujet TEXT NOT NULL,
      contenu TEXT NOT NULL,
      destinataire TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      used INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_twa_tokens_expires ON twa_tokens(expires_at);

    CREATE TABLE IF NOT EXISTS twa_task_tokens (
      id TEXT PRIMARY KEY,
      task_ids_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_twa_task_tokens_expires ON twa_task_tokens(expires_at);

    CREATE TABLE IF NOT EXISTS notion_containers (
      domain TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sandbox_results (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      output TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL
    );
  `);

  // Migration : ajouter notion_page_id si absent
  try {
    db.exec(`ALTER TABLE projects ADD COLUMN notion_page_id TEXT;`);
  } catch (_) { /* colonne déjà présente */ }

  // Migration : ajouter notion_section_ids si absent
  try {
    db.exec(`ALTER TABLE projects ADD COLUMN notion_section_ids TEXT;`);
  } catch (_) { /* colonne déjà présente */ }

  // Migration : ajouter embedding aux fragments si absent
  try {
    db.exec(`ALTER TABLE fragments ADD COLUMN embedding TEXT;`);
  } catch (_) { /* colonne déjà présente */ }
  
  // Pré-remplir les projets actifs
  const insertProject = db.prepare(`
    INSERT OR IGNORE INTO projects (name, domain, description, keywords) VALUES (?, ?, ?, ?)
  `);
  
  insertProject.run('Portage repas', 'pro', 'Service de portage quotidien', JSON.stringify(['portage','livraison','bénéficiaires']));
  insertProject.run('Restauration scolaire', 'pro', 'Cantine scolaire', JSON.stringify(['scolaire','école','cantine','enfants']));
  insertProject.run('Mutualia', 'pro', 'Projets avec Fondation Mutualia', JSON.stringify(['mutualia','fondation','évaluation']));
  
  console.log(JSON.stringify({
    level: 'info',
    event: 'database_initialized',
    path: dbPath
  }));
  
  return db;
}

export function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}
