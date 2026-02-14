# Séquence 14 — MÉMOIRE PERSISTANTE

## Prérequis
- Phase 3 complète (séquences 00 à 13)
- Context Store SQLite fonctionnel (séquence 04)
- Cron synthèse quotidienne fonctionnel (séquence 13)
- Telegram sender fonctionnel (séquence 05)

## Mission
Transformer la mémoire glissante de 24h en mémoire à trois échelles : immédiate (fragments récents), hebdomadaire (résumés compressés des 7 derniers jours), et mensuelle (résumé du mois). Le bot se souvient de ce qui s'est passé il y a 3 semaines sans exploser le contexte LLM.

## Principe

```
┌─────────────────────────────────────────────────┐
│              Contexte injecté au LLM            │
│                                                 │
│  🔴 Immédiat : 15 derniers fragments (24h)      │
│  🟡 Semaine  : résumé de chaque jour (7 jours)  │
│  🟢 Mois     : résumé du mois en cours          │
│  🔵 Projets  : fiches projets actifs enrichies   │
│                                                 │
│  Budget cible : ~2000 tokens de contexte max    │
└─────────────────────────────────────────────────┘
```

## Fichiers à créer

```
src/
├── db/
│   └── summaries.js          # CRUD résumés (daily, weekly, monthly)
└── cron/
    └── memory-compressor.js  # Compression hebdo + mensuelle
```

## Fichiers à modifier

```
src/db/init.js                # Nouvelle table summaries
src/llm/context-builder.js    # Injecter la mémoire multi-échelles
src/cron/daily-synthesis.js   # Sauvegarder le résumé en base (pas juste Telegram)
src/index.js                  # Lancer le cron de compression
```

## Specs détaillées

### Modification de src/db/init.js

Ajouter la table `summaries` :

```sql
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
```

La contrainte `UNIQUE(type, period_start)` évite les doublons si le cron tourne deux fois.

### src/db/summaries.js

```javascript
import Database from 'better-sqlite3';
import { config } from '../config.js';
import path from 'path';

const db = new Database(path.join(config.dataDir, 'dispatcher.db'));

export function saveSummary({ type, periodStart, periodEnd, content, fragmentCount, projectsMentioned }) {
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO summaries (type, period_start, period_end, content, fragment_count, projects_mentioned)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  return stmt.run(type, periodStart, periodEnd, content, fragmentCount, JSON.stringify(projectsMentioned || []));
}

export function getSummaries(type, limit = 7) {
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = ?
    ORDER BY period_start DESC
    LIMIT ?
  `);
  return stmt.all(type, limit);
}

export function getSummaryForPeriod(type, periodStart) {
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = ? AND period_start = ?
  `);
  return stmt.get(type, periodStart);
}

export function getDailySummariesForWeek(weekStart) {
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = 'daily'
    AND period_start >= ?
    AND period_start < date(?, '+7 days')
    ORDER BY period_start ASC
  `);
  return stmt.all(weekStart, weekStart);
}

export function getDailySummariesForMonth(year, month) {
  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  const stmt = db.prepare(`
    SELECT * FROM summaries
    WHERE type = 'daily'
    AND period_start LIKE ?
    ORDER BY period_start ASC
  `);
  return stmt.all(`${monthStr}%`);
}
```

### Modification de src/cron/daily-synthesis.js

La synthèse quotidienne doit maintenant **aussi** sauvegarder en base. Modifier la fonction `generateAndSendSynthesis()` :

```javascript
import { saveSummary } from '../db/summaries.js';

async function generateAndSendSynthesis() {
  try {
    const fragments = getRecentFragments('nico', 50);
    const todayFragments = fragments.filter(f => {
      const fDate = new Date(f.created_at);
      const today = new Date();
      return fDate.toDateString() === today.toDateString();
    });

    if (todayFragments.length === 0) {
      return;
    }

    const reminders = getPendingReminders();
    const projects = getActiveProjects();

    // Extraire les projets mentionnés aujourd'hui
    const projectsMentioned = [...new Set(
      todayFragments
        .filter(f => f.linked_project)
        .map(f => f.linked_project)
    )];

    const synthesisPrompt = `
Génère un résumé concis de la journée de Nico. Deux formats requis :

FORMAT 1 — TELEGRAM (envoyé à l'utilisateur) :
📊 *Résumé du jour*
✅ X tâches créées (détail pro/perso)
📅 X événements planifiés
📧 X brouillons mail
⏰ X rappels programmés
💡 *Suggestions :* [1-2 suggestions max]

FORMAT 2 — MÉMOIRE (stocké en base, max 300 mots) :
Un paragraphe factuel résumant : les actions principales, les projets touchés,
les décisions prises, les sujets en attente. Pas d'emojis, pas de formatage.
Ce résumé sera relu par le LLM dans les jours suivants pour se souvenir.

ACTIVITÉ DU JOUR (${todayFragments.length} messages) :
${todayFragments.map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  return \`- "\${f.message_text}" → \${actions.map(a => a.tool).join(', ') || 'aucune action'}\`;
}).join('\\n')}

RAPPELS EN ATTENTE :
${reminders.map(r => \`- \${r.message} (\${r.trigger_at})\`).join('\\n') || 'Aucun'}

PROJETS ACTIFS :
${projects.map(p => \`- \${p.name}\`).join('\\n')}

Réponds au format :
---TELEGRAM---
[contenu telegram]
---MEMOIRE---
[contenu mémoire]
`;

    const response = await callLLM(synthesisPrompt, {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 800,
      tools: [],
      systemPrompt: 'Tu génères des résumés quotidiens. Respecte strictement le format demandé avec les deux sections.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      const text = textBlock.text;

      // Extraire les deux sections
      const telegramMatch = text.match(/---TELEGRAM---\s*([\s\S]*?)(?=---MEMOIRE---|$)/);
      const memoireMatch = text.match(/---MEMOIRE---\s*([\s\S]*?)$/);

      const telegramText = telegramMatch ? telegramMatch[1].trim() : text;
      const memoireText = memoireMatch ? memoireMatch[1].trim() : text;

      // 1. Envoyer sur Telegram (comme avant)
      await sendTelegramMessage(telegramText);
      console.log('[SYNTHESIS] Daily synthesis sent to Telegram');

      // 2. Sauvegarder en base (NOUVEAU)
      const today = new Date().toISOString().split('T')[0];
      saveSummary({
        type: 'daily',
        periodStart: today,
        periodEnd: today,
        content: memoireText,
        fragmentCount: todayFragments.length,
        projectsMentioned: projectsMentioned
      });
      console.log('[SYNTHESIS] Daily summary saved to DB');
    }
  } catch (err) {
    console.error('[SYNTHESIS] Failed:', err.message);
  }
}
```

### src/cron/memory-compressor.js

Deux compressions automatiques :
- **Hebdomadaire** : chaque lundi à 6h, compresse les 7 résumés quotidiens de la semaine précédente
- **Mensuelle** : le 1er de chaque mois à 6h, compresse les résumés quotidiens du mois précédent

```javascript
import { getDailySummariesForWeek, getDailySummariesForMonth, saveSummary } from '../db/summaries.js';
import { callLLM } from '../llm/client.js';
import dayjs from 'dayjs';

export function startMemoryCompressor() {
  setInterval(async () => {
    const now = dayjs();

    // Compression hebdomadaire : lundi à 6h00
    if (now.day() === 1 && now.hour() === 6 && now.minute() === 0) {
      await compressWeekly();
    }

    // Compression mensuelle : 1er du mois à 6h05
    if (now.date() === 1 && now.hour() === 6 && now.minute() === 5) {
      await compressMonthly();
    }
  }, 60 * 1000);

  console.log('[CRON] Memory compressor started (weekly Mon 6:00, monthly 1st 6:05)');
}

async function compressWeekly() {
  try {
    // Semaine précédente : lundi à dimanche
    const weekStart = dayjs().subtract(7, 'day').startOf('week').add(1, 'day').format('YYYY-MM-DD');
    const weekEnd = dayjs().subtract(1, 'day').format('YYYY-MM-DD');

    const dailySummaries = getDailySummariesForWeek(weekStart);
    if (dailySummaries.length === 0) {
      console.log('[COMPRESSOR] No daily summaries for last week, skipping');
      return;
    }

    const totalFragments = dailySummaries.reduce((sum, s) => sum + s.fragment_count, 0);
    const allProjects = [...new Set(
      dailySummaries.flatMap(s => {
        try { return JSON.parse(s.projects_mentioned || '[]'); }
        catch { return []; }
      })
    )];

    const prompt = `Compresse ces résumés quotidiens en UN résumé hebdomadaire de 200 mots maximum.
Garde : les décisions clés, les projets avancés, les sujets en attente, les patterns récurrents.
Supprime : les détails opérationnels quotidiens, les doublons.

Semaine du ${weekStart} au ${weekEnd} (${totalFragments} messages, ${dailySummaries.length} jours actifs) :

${dailySummaries.map(s => `### ${s.period_start}\n${s.content}`).join('\n\n')}

Réponds uniquement avec le résumé, sans titre ni formatage.`;

    const response = await callLLM(prompt, {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 400,
      tools: [],
      systemPrompt: 'Tu compresses des résumés quotidiens en résumé hebdomadaire factuel et concis.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      saveSummary({
        type: 'weekly',
        periodStart: weekStart,
        periodEnd: weekEnd,
        content: textBlock.text.trim(),
        fragmentCount: totalFragments,
        projectsMentioned: allProjects
      });
      console.log(`[COMPRESSOR] Weekly summary saved: ${weekStart} → ${weekEnd}`);
    }
  } catch (err) {
    console.error('[COMPRESSOR] Weekly compression failed:', err.message);
  }
}

async function compressMonthly() {
  try {
    // Mois précédent
    const lastMonth = dayjs().subtract(1, 'month');
    const year = lastMonth.year();
    const month = lastMonth.month() + 1;
    const monthStart = lastMonth.startOf('month').format('YYYY-MM-DD');
    const monthEnd = lastMonth.endOf('month').format('YYYY-MM-DD');

    const dailySummaries = getDailySummariesForMonth(year, month);
    if (dailySummaries.length === 0) {
      console.log('[COMPRESSOR] No daily summaries for last month, skipping');
      return;
    }

    const totalFragments = dailySummaries.reduce((sum, s) => sum + s.fragment_count, 0);
    const allProjects = [...new Set(
      dailySummaries.flatMap(s => {
        try { return JSON.parse(s.projects_mentioned || '[]'); }
        catch { return []; }
      })
    )];

    const prompt = `Compresse ces résumés quotidiens en UN résumé mensuel de 300 mots maximum.
Garde : les tendances du mois, les projets majeurs et leur avancement, les décisions structurantes,
les problèmes récurrents, les patterns (ex: "commande Pomona chaque mardi").
Supprime : les détails opérationnels, les événements ponctuels sans suite.

Mois de ${lastMonth.format('MMMM YYYY')} (${totalFragments} messages, ${dailySummaries.length} jours actifs) :

${dailySummaries.map(s => `### ${s.period_start}\n${s.content}`).join('\n\n')}

Réponds uniquement avec le résumé, sans titre ni formatage.`;

    const response = await callLLM(prompt, {
      model: 'claude-haiku-4-5-20251001',
      maxTokens: 500,
      tools: [],
      systemPrompt: 'Tu compresses des résumés quotidiens en résumé mensuel stratégique et concis.'
    });

    const textBlock = response.content.find(b => b.type === 'text');
    if (textBlock) {
      saveSummary({
        type: 'monthly',
        periodStart: monthStart,
        periodEnd: monthEnd,
        content: textBlock.text.trim(),
        fragmentCount: totalFragments,
        projectsMentioned: allProjects
      });
      console.log(`[COMPRESSOR] Monthly summary saved: ${monthStart} → ${monthEnd}`);
    }
  } catch (err) {
    console.error('[COMPRESSOR] Monthly compression failed:', err.message);
  }
}
```

### Modification de src/llm/context-builder.js

Enrichir le contexte avec la mémoire multi-échelles :

```javascript
import { getRecentFragments } from '../db/fragments.js';
import { getActiveProjects } from '../db/projects.js';
import { getPendingReminders } from '../db/reminders.js';
import { getSummaries } from '../db/summaries.js';

export function buildContext(userId) {
  const fragments = getRecentFragments(userId, 15);
  const projects = getActiveProjects();
  const reminders = getPendingReminders();

  // NOUVEAU : mémoire multi-échelles
  const weeklySummaries = getSummaries('weekly', 4);  // 4 dernières semaines
  const monthlySummaries = getSummaries('monthly', 2); // 2 derniers mois

  const recentProjects = [...new Set(
    fragments
      .filter(f => f.linked_project)
      .map(f => f.linked_project)
  )];

  return `
## Contexte actuel
Date et heure : ${new Date().toISOString()}

### Mémoire long terme
${monthlySummaries.length > 0
  ? monthlySummaries.map(s =>
    `**${s.period_start} → ${s.period_end}** (${s.fragment_count} messages)\n${s.content}`
  ).join('\n\n')
  : 'Pas encore de mémoire mensuelle.'}

### Mémoire moyen terme (dernières semaines)
${weeklySummaries.length > 0
  ? weeklySummaries.map(s =>
    `**Semaine ${s.period_start}** (${s.fragment_count} msg) : ${s.content}`
  ).join('\n')
  : 'Pas encore de mémoire hebdomadaire.'}

### Dernières interactions (24h)
${fragments.map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  const actionSummary = actions.map(a => `${a.tool}(${JSON.stringify(a.params).substring(0, 80)})`).join(', ');
  return `- [${f.created_at}] "${f.message_text}" → ${actionSummary || 'aucune action'}${f.linked_project ? ` [Projet: ${f.linked_project}]` : ''}`;
}).join('\n') || 'Aucune interaction récente.'}

### Projets actifs
${projects.map(p => `- ${p.name} (${p.domain}) : ${p.description}`).join('\n')}

### Projets mentionnés récemment
${recentProjects.join(', ') || 'Aucun'}

### Rappels en attente
${reminders.map(r => `- ${r.message} (prévu : ${r.trigger_at})`).join('\n') || 'Aucun'}
`;
}
```

### Modification de src/index.js

Ajouter le cron de compression :

```javascript
import { startMemoryCompressor } from './cron/memory-compressor.js';
startMemoryCompressor();
```

## Estimation coûts mémoire

- Compression hebdomadaire : 1 appel Haiku/semaine × ~1500 tokens = ~$0.001/semaine
- Compression mensuelle : 1 appel Haiku/mois × ~3000 tokens = ~$0.002/mois
- Contexte enrichi par message : ~500 tokens supplémentaires × 30 msg/jour = ~$0.005/jour
- **Surcoût total : ~$0.20/mois** (négligeable)

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Vérifier que la synthèse quotidienne sauvegarde en base
curl http://localhost:3100/synthesis
# → Message reçu sur Telegram ET :
sqlite3 data/dispatcher.db "SELECT type, period_start, substr(content, 1, 100) FROM summaries;"
# → 1 ligne de type 'daily'

# Test 2 : Insérer des résumés quotidiens manuellement pour tester la compression
sqlite3 data/dispatcher.db "
INSERT INTO summaries (type, period_start, period_end, content, fragment_count, projects_mentioned)
VALUES
('daily', '2025-06-09', '2025-06-09', 'Lundi : commande Pomona passée, 3 tâches scolaire, RDV Mutualia planifié', 8, '[\"Restauration scolaire\",\"Mutualia\"]'),
('daily', '2025-06-10', '2025-06-10', 'Mardi : livraison reçue, problème barquettes, mail fournisseur', 5, '[\"Portage repas\"]'),
('daily', '2025-06-11', '2025-06-11', 'Mercredi : menu semaine validé, formation HACCP rappelée', 4, '[\"Restauration scolaire\"]'),
('daily', '2025-06-12', '2025-06-12', 'Jeudi : inventaire stock, commande Transgourmet', 6, '[\"Portage repas\"]'),
('daily', '2025-06-13', '2025-06-13', 'Vendredi : bilan semaine, 2 tâches perso, RDV dentiste créé', 7, '[]');
"

# Test 3 : Endpoint de test compression (ajouter temporairement)
# GET /test-compress → appelle compressWeekly() manuellement
curl http://localhost:3100/test-compress
sqlite3 data/dispatcher.db "SELECT type, period_start, period_end, substr(content, 1, 150) FROM summaries WHERE type = 'weekly';"
# → 1 ligne weekly avec un résumé compressé

# Test 4 : Vérifier que le contexte est enrichi
# Envoyer un message et vérifier dans les logs que le contexte
# contient les sections "Mémoire long terme" et "Mémoire moyen terme"
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Où en est le projet Mutualia ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → La réponse du LLM devrait faire référence à l'historique
#   (ex: "D'après l'activité récente, le RDV Mutualia a été planifié lundi...")
```

## Ce que la séquence suivante attend
- La table `summaries` existe avec 3 types : daily, weekly, monthly
- Le cron quotidien sauvegarde un résumé en base chaque soir
- Le cron de compression crée des résumés hebdo (lundi 6h) et mensuels (1er du mois 6h05)
- Le context-builder injecte la mémoire à 3 échelles dans le prompt LLM
- Le budget de contexte reste sous ~2000 tokens
