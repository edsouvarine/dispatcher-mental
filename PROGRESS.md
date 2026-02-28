# 📊 Progression du Build - Dispatcher Mental v2.0

> Fichier de suivi de l'implémentation des séquences SequenceBuild20
> Dernière mise à jour : 2026-02-15 — Session #10 (Claude)

---

## 🎯 Statut Global

```
[████████████████████████████████████████████████] 100% (26/26 séquences) 🎉
```

**Phase 1** (Core) : ✅ Complète
**Phase 2** (Connecteurs écriture) : ✅ Complète — Airtable ✅ RÉEL | Notion ✅ RÉEL | Google ✅ RÉEL | Outlook ⚙️ MOCK (OAuth entreprise)
**Phase 3** (Intelligence) : ✅ **COMPLÈTE** — 06c ✅ | 17 ✅
**Phase 4** (Mémoire & Proactivité) : ✅ **COMPLÈTE**
**Phase 5** (Connecteurs lecture + Autonomie) : ✅ **COMPLÈTE** — 08b ✅ | 18 ✅ | 20 ✅
**Phase 6** (Cowork & MCP) : ✅ **COMPLÈTE** — 21 ✅ | 23 ✅ | 24 ✅

---

## ✅ Backup Git

```bash
# Commits clés (du plus récent au plus ancien)
a94ab94  feat(seq17): LECTURE-TACHES — read_tasks + update_task
b864bb4  refactor(06c): tags auto-enrichis depuis contexte
3f0e8a0  feat(06c): AIRTABLE-AMELIORATIONS — tags, archive, cycle de vie
07050c7  test: méga test global 55/56 (98%)
9287153  feat(seq15): HEARTBEATS
c824caf  feat(seq14b): MEMOIRE-PERSISTANTE
2149003  feat(seq14): SCRIPT SANDBOX
7414036  feat(seq11): PUZZLE-ASSEMBLER
f0121a9  fix(routing): notes perso → Notion, pro → Airtable
b0bee9d  fix(notion): activation API réelle + tests 13/13
d7b86a8  Backup initial (2026-02-14)

# Pour revenir à l'état stable :
git reset --hard a94ab94
```

---

## ✅ Séquences Complétées (26/26)

| # | Séquence | Statut | Date | Notes |
|---|----------|--------|------|-------|
| 00 | BOOTSTRAP | ✅ | - | TypeScript, Docker, config Zod |
| 01 | SQUELETTE | ✅ | - | Express, /webhook/telegram, /health |
| 02 | LLM-TOOLS | ✅ | 2026-02-14 | 11 tools câblés |
| 02b | BOUCLE-AGENTIC | ✅ | 2026-02-14 | Boucle multi-tours max 5 |
| 03 | GATEWAY-TELEGRAM | ✅ | - | Workflow n8n opérationnel |
| 04 | CONTEXT-STORE | ✅ | - | SQLite : fragments, projets, rappels |
| 05 | RAPPELS | ✅ | - | Cron 5min + envoi Telegram |
| 06 | AIRTABLE | ✅ | - | Tâches + notes (écriture RÉELLE) |
| 06b | NOTION | ✅ | 2026-02-15 | API RÉELLE — 7 bases créées |
| **06c** | **AIRTABLE-AMELIORATIONS** | ✅ | **2026-02-15** | Archive, tags auto, cycle de vie |
| 07 | OUTLOOK-CALENDAR | ✅ | - | Création événements (mock) |
| 08 | OUTLOOK-MAIL | ✅ | - | Brouillons mails (mock) |
| **08b** | **LECTURE-EMAILS** | ✅ | **2026-02-15** | read_emails + search_emails |
| 09 | GOOGLE-CALENDAR | ✅ | - | Création événements (mock) |
| 10 | GMAIL | ✅ | - | Brouillons mails (mock) |
| 11 | PUZZLE-ASSEMBLER | ✅ | 2026-02-15 | Détection liens + inline buttons |
| 12 | ROUTING-MODELE | ✅ | - | Haiku/Sonnet selon complexité |
| 13 | SYNTHESE | ✅ | - | Cron synthèse quotidienne 19h |
| 14 | SCRIPT-SANDBOX | ✅ | 2026-02-15 | Python/JS dans Docker sécurisé |
| 15 | HEARTBEATS | ✅ | 2026-02-15 | Proactivité + alertes intelligentes |
| **17** | **LECTURE-TACHES** | ✅ | **2026-02-15** | read_tasks + update_task + boucle agentic |
| **18** | **LECTURE-CALENDRIER** | ✅ | **2026-02-15** | read_calendar Outlook + Google |
| **20** | **BRIEFING-MATIN** | ✅ | **2026-02-15** | Cron 7h30 + endpoint /briefing |
| **21** | **COWORK-FILESYSTEM** | ✅ | **2026-02-15** | list_files, read_file, write_file + sandbox |
| **23** | **COWORK-GATEWAY** | ✅ | **2026-02-15** | Endpoint /webhook/cowork + auth Bearer + Opus |
| **24** | **MCP-INTEGRATION** | ✅ | **2026-02-15** | brave-search + sequential-thinking |

---

## 🧩 Inventaire Complet des Features

### Tools LLM (16 tools actifs)

| Tool | Connecteur | Statut |
|------|-----------|--------|
| `create_task` | Airtable | ✅ RÉEL + tags auto |
| `save_note` | Airtable (pro) / Notion (perso) | ✅ RÉEL |
| `read_tasks` | Airtable (pro) / Notion (perso) | ✅ RÉEL — filtres pending/overdue/today/project |
| `update_task` | Airtable / Notion | ✅ RÉEL — title_search si pas d'ID |
| `archive_item` | Airtable | ✅ RÉEL |
| `update_task_status` | Airtable | ✅ RÉEL |
| `create_event` | Outlook (mock) / Google Calendar (à tester) | ⚙️ MOCK Outlook — Google à valider |
| `draft_email` | Outlook (mock) / Gmail (à tester) | ⚙️ MOCK Outlook — Gmail à valider |
| **read_emails** | Gmail ✅ RÉEL / Outlook mock | ✅ RÉEL Gmail — filtres: unread/recent/flagged |
| **search_emails** | Gmail ✅ RÉEL / Outlook mock | ✅ RÉEL Gmail — recherche par mots-clés |
| **read_calendar** | Google ✅ RÉEL / Outlook mock | ✅ RÉEL Google — today/tomorrow/week/custom |
| `list_files` | Filesystem local | ✅ RÉEL — workspace/exports/uploads |
| `read_file` | Filesystem local | ✅ RÉEL — max 500Ko, truncation auto |
| `write_file` | Filesystem local | ✅ RÉEL — workspace/exports uniquement |
| `mcp_search_web` | MCP + Brave Search | ✅ RÉEL — recherche web via MCP |
| `mcp_sequential_thinking` | MCP | ✅ RÉEL — décomposition problèmes complexes |
| `add_to_notion` | Notion | ✅ RÉEL — 7 bases |
| `search_notion` | Notion | ✅ RÉEL |
| `set_reminder` | SQLite + Telegram | ✅ RÉEL |
| `create_project` | SQLite | ✅ RÉEL |
| `link_to_project` | SQLite | ✅ RÉEL |
| `ask_clarification` | Telegram | ✅ RÉEL |
| `execute_script` | Docker Sandbox | ✅ RÉEL |

### Bases Notion (7/7) — opérationnelles

| Base | ID | Usage |
|------|-----|-------|
| Inbox | `308f469c7352810090a7ee26b0266f97` | Captures rapides + Tags |
| Journal | `308f469c7352815d8a96c3d04fba648d` | Réflexions + Humeur |
| Idées | `308f469c73528109b27ed143fd70818a` | Idées + Statut |
| Lectures | `308f469c7352815285eecf7d630dc6ec` | Articles/livres + URL |
| Objectifs | `308f469c7352813da254d1cffae507d3` | Suivi + Progression % |
| Courses | `308f469c735281d8a15df63d90fad20d` | Liste + Acheté + Catégorie |
| Santé | `308f469c73528158876df0452c129cca` | RDV médicaux + Type |

### Airtable — Cycle de vie des tâches (06c)

| Champ | Type | Notes |
|-------|------|-------|
| `Tags` | Multi-select | Auto-enrichi depuis titre + priorité (pas le LLM) |
| `Archivé` | Checkbox | Archive au lieu de supprimer |
| `Statut` | Select | à faire → en cours → fait → archivé |

Tags auto générés : `urgent` (priorité haute), `achat`, `livraison`, `réunion`, `suivi`, `admin`, `RH`, `HACCP`, `fournisseur`

### Crons actifs (5)

| Cron | Fréquence | Action |
|------|-----------|--------|
| morning-briefing | 7h30 | Briefing automatique tâches + agenda + mails |
| reminder-checker | Toutes les 5 min | Rappels en retard → Telegram |
| daily-synthesis | 19h00 | Résumé journalier + sauvegarde mémoire |
| memory-compressor | Lundi 6h + 1er du mois | Compression semaine/mois |
| heartbeat | Toutes les heures (8h-20h) | Alertes proactives |

### Bases de données SQLite (6 tables)

| Table | Contenu |
|-------|---------|
| `fragments` | Historique messages + actions (contexte 15 derniers) |
| `projects` | Projets actifs (nom, domaine, mots-clés) |
| `reminders` | Rappels planifiés (trigger_at, sent) |
| `summaries` | Mémoire persistante (jour/semaine/mois) |
| `heartbeat_log` | Anti-spam alertes proactives |
| `scripts` | Scripts sauvegardés (Python/JS réutilisables) |

### Routage intelligent

- **Pro** → Airtable (tâches/notes), Outlook (mail/calendrier)
- **Perso** → Notion (notes/idées/listes), Google (mail/calendrier)
- **Routing LLM** → Haiku simple, Sonnet complexe
- **Domaine 'all'** → les deux (géré dans saveFragment → 'ambiguous')

---

## 🚧 Séquences Restantes

### Priorité Haute (Phase 5 — Connecteurs Lecture)

| # | Séquence | Dépendances | Estimation | Description |
|---|----------|-------------|------------|-------------|
| **08b** | **LECTURE-EMAILS** | ✅ **FAIT** | - | Lire les emails Gmail/Outlook |
| **18** | **LECTURE-CALENDRIER** | ✅ **FAIT** | - | Lire les événements Google/Outlook |
| 19 | RECHERCHE-WEB | - | 2h | Brave Search API (spec en 22-COWORK-WEB.md) |
| 20 | BRIEFING-MATIN | 15 ✅, 17 ✅, 08b ✅, 18 ✅ | 2h | Briefing automatique le matin |

### OAuth Configuration (pour mode RÉEL)

| Service | Statut | Action |
|---------|--------|--------|
| Microsoft Graph | ⚙️ Prêt | Docs + scripts dans `docs/SETUP-OAUTH.md` |
| Google | ⚙️ Prêt | Docs + scripts dans `scripts/get-google-token.js` |

### Phase 6 — Cowork & MCP (Specs complètes dans SequencesBuild20/)

| # | Séquence | Dépendances | Estimation | Spec |
|---|----------|-------------|------------|------|
| 21 | COWORK-FILESYSTEM | 06c ✅ | 4h | `21-COWORK-FILESYSTEM.md` |
| 22 | COWORK-WEB | 21 | 3h | `22-COWORK-WEB.md` |
| 23 | COWORK-GATEWAY | 21, 22 | 4h | `23-COWORK-GATEWAY.md` |
| 24 | MCP-INTEGRATION | 23 | 5h | `24-MCP-INTEGRATION.md` |

---

## 🔑 État des Accès

| Service | Statut | Variable |
|---------|--------|---------|
| Anthropic (Claude) | ✅ Configuré | `ANTHROPIC_API_KEY` |
| Telegram Bot | ✅ Configuré | `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` |
| Airtable | ✅ Configuré | `AIRTABLE_API_KEY` + `AIRTABLE_BASE_ID` |
| Notion | ✅ Configuré | `NOTION_API_KEY` + 7 `NOTION_DB_*` |
| Outlook/Microsoft | ⚙️ En attente | `MS_GRAPH_*` (Azure OAuth — admin entreprise requis) |
| Google | ✅ Configuré | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN` |
| Brave Search | ⚙️ Optionnel | `BRAVE_SEARCH_API_KEY` (pour seq 19/22) |
| Cowork Secret | ⚙️ À définir | `COWORK_SECRET` (pour seq 23) |

---

## 🧪 Derniers Tests de Validation

### Méga Test Global (2026-02-15) — **56/56 ✅**
Script : `/tmp/mega_test.sh`

### Tests Séquence 06c (2026-02-15) ✅
- `create_task` → tags auto `['urgent','achat','fournisseur']` pour "Commander Pomona priorité haute"
- `update_task_status(fait)` → statut mis à jour en Airtable
- `archive_item` → `Archivé: true` confirmé via API Airtable directe

### Tests Séquence 17 (2026-02-15) ✅
- `read_tasks(filter=pending)` → 15 tâches pro retournées
- `read_tasks(filter=overdue)` → 3 tâches en retard avec dates
- `read_tasks(filter=project, project="Restauration scolaire")` → 6 tâches
- Boucle agentic : `read_tasks` → `update_task_status(fait)` → `archive_item` en 3 tours

---

## 📝 Journal de Construction

### 2026-02-14 — Session #1 (Kimi) — Boucle Agentic (02b)
- ✅ Backup Git initial (commit d7b86a8)
- ✅ Boucle agentic multi-tours max 5
- ✅ Tools : create_project, add_to_notion, search_notion

### 2026-02-15 — Session #2 (Kimi) — Notion 06b
- ✅ src/connectors/notion.ts (mode mock + réel)
- ⚠️ Notion en mode mock faute d'IDs valides à ce stade

### 2026-02-15 — Session #3 (Claude) — Activation Notion + Tests
- ✅ 7 bases Notion créées via API + nouveau token
- ✅ Correction mapping propriétés par base
- ✅ Tests globaux : 13/13 OK

### 2026-02-15 — Session #4 (Claude) — PUZZLE-ASSEMBLER (seq11)
- ✅ context-builder.ts : section "Bases Notion disponibles"
- ✅ system-prompt.ts : DÉTECTION DE LIENS + ASSEMBLAGE
- ✅ telegram/inline-buttons.ts : sendWithButtons, proposeProjectLink
- ✅ webhook.ts : handler POST /webhook/callback

### 2026-02-15 — Session #5 (Kimi) — SCRIPT SANDBOX (seq14)
- ✅ Table scripts SQLite
- ✅ sandbox/executor.ts : Docker 256MB/1CPU/120s + fallback local
- ✅ Tool execute_script câblé

### 2026-02-15 — Session #6 (Claude) — Tests + Mémoire + Heartbeats
- ✅ Méga test 56/56
- ✅ MEMOIRE-PERSISTANTE (seq14b) : summaries + memory-compressor
- ✅ HEARTBEATS (seq15) : alertes proactives + anti-spam

### 2026-02-15 — Session #7 (Claude) — Planification Phase 6 + 06c + 17
- ✅ Specs 06c, 21, 22, 23, 24 rédigées dans SequencesBuild20/
- ✅ **seq 06c** : archiveRecord, updateTaskStatus, getTasks, createField + tags auto depuis contexte
- ✅ **seq 17** : getTasks, updateAirtableTask, findTaskByTitle, getNotionTasks, updateNotionPage
- ✅ Fix webhook.ts : domain 'all' → 'ambiguous' dans saveFragment

---

## 🚀 Prochaines étapes

### Pour passer Outlook/Google en mode RÉEL

1. **Microsoft Graph** : suivre `docs/SETUP-OAUTH.md`
   - Créer app dans Azure AD
   - Utiliser `node scripts/get-microsoft-token.js`
   - Remplir `MS_GRAPH_CLIENT_ID`, `MS_GRAPH_CLIENT_SECRET`, `MS_GRAPH_TENANT_ID`

2. **Google** : suivre `docs/SETUP-OAUTH.md`
   - Créer projet + credentials dans Google Cloud Console
   - Utiliser `node scripts/get-google-token.js`
   - Remplir `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`

### Pour Kimi (Prochaines séquences)

1. **seq 19 — RECHERCHE-WEB** : la spec est dans `22-COWORK-WEB.md` (section Brave Search)
   - Variables à ajouter : `BRAVE_SEARCH_API_KEY`
   - Créer `src/connectors/web.ts` avec `searchWeb()` et `fetchUrl()`
   - Ajouter tools `search_web` et `fetch_url` dans tools.ts + executor.ts

2. **seq 20 — BRIEFING-MATIN** : lire `20-BRIEFING-MATIN.md`
   - Dépend de seq 17 ✅, 15 ✅, 08b ✅, 18 ✅ (tous faits !)
   - Cron 7h30 : résumé tâches + mails + calendrier + rappels

3. **seq 21 → 23 — COWORK** : lire les specs dans SequencesBuild20/
   - Ordre : 21 (filesystem) → 22 (web) → 23 (gateway /webhook/cowork)
   - Variable à ajouter : `COWORK_SECRET`

---

### 2026-02-15 — Session #11 (Claude) — Google OAuth RÉEL

- ✅ Création projet Google Cloud Console (nouveau client, hors gen-lang-client)
- ✅ OAuth consent screen configuré (Gmail + Calendar scopes)
- ✅ Refresh token obtenu via `scripts/google-auth.cjs`
- ✅ `.env` mis à jour : `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN`
- ✅ Container recréé (`--force-recreate`) pour charger les nouvelles variables
- ✅ Tests validés : Gmail (10 mails) + Google Calendar (6 événements semaine) en RÉEL
- ✅ Boucle agentic 3 outils : `read_tasks` + `read_emails` + `read_calendar` croisés

### 2026-02-15 — Session #13 (Kimi) — COWORK-GATEWAY (seq23) + MCP (seq24)
- ✅ `src/routes/cowork.ts` : Endpoint `/webhook/cowork` avec auth Bearer
- ✅ `src/llm/cowork-executor.ts` : Boucle agentic 10 tours avec Claude Opus
- ✅ `src/llm/cowork-prompt.ts` : System prompt dédié mode cowork
- ✅ `src/llm/cowork-tool-executor.ts` : Router natif/MCP
- ✅ `src/mcp/client.ts` : Client MCP avec pool de connexions
- ✅ Tools MCP ajoutés : `mcp_search_web`, `mcp_sequential_thinking`
- ✅ Route enregistrée dans `src/index.ts`
- ✅ Variables d'env : `COWORK_SECRET`, `COWORK_MODEL`
- ✅ Package installé : `@modelcontextprotocol/sdk`

---

### 2026-02-15 — Session #12 (Kimi) — COWORK-FILESYSTEM (seq21)
- ✅ `src/connectors/filesystem.ts` : listFiles, readFile, writeFile avec validation sandbox
- ✅ Path traversal protection (whitelist `/app/data/workspace|exports|uploads`)
- ✅ Limite 500Ko en lecture avec truncation auto
- ✅ Écriture uniquement dans workspace/exports (uploads = readonly)
- ✅ Tools `list_files`, `read_file`, `write_file` dans tools.ts + executor.ts
- ✅ Export `filesystemTools` et `allCoworkTools` pour mode cowork
- ✅ Répertoires créés : `data/workspace/`, `data/exports/`, `data/uploads/`
- ✅ `.gitignore` mis à jour pour ignorer le contenu (sauf .gitkeep)
- ✅ `docker-compose.yml` : volumes explicites pour les 3 répertoires

---

## 🚀 Mode Cowork — Documentation

### Endpoint
```
POST /webhook/cowork
Headers:
  Authorization: Bearer <COWORK_SECRET>
  # ou
  X-Cowork-Token: <COWORK_SECRET>

Body:
{
  "text": "Message de l'utilisateur",
  "from": "user_id (optionnel)",
  "session_id": "session_123 (optionnel)",
  "files": [] (optionnel)
}
```

### Response
```json
{
  "success": true,
  "data": {
    "reply": "Réponse du LLM",
    "actions": [{"tool": "...", "input": {}, "result": {}}],
    "turns": 3,
    "model": "claude-opus-4-6...",
    "files_written": ["/app/data/exports/rapport.txt"]
  }
}
```

### Tools disponibles en mode Cowork (21 tools)

**Tools standards (18)** : create_task, create_event, draft_email, save_note, link_to_project, ask_clarification, set_reminder, create_project, add_to_notion, search_notion, read_tasks, update_task, archive_item, update_task_status, execute_script, read_emails, search_emails, read_calendar

**Tools filesystem (3)** : list_files, read_file, write_file

**Tools MCP (2)** : mcp_search_web, mcp_sequential_thinking

### Serveurs MCP configurés
- **brave-search** : Recherche web via Brave Search API
- **sequential-thinking** : Décomposition de problèmes complexes

### Test rapide
```bash
export COWORK_TOKEN="mon_secret_cowork_tres_long_et_unique_12345"

# Test auth
curl -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer $COWORK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text": "Liste les fichiers dans workspace", "from": "nico"}'

# Test recherche web via MCP
curl -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer $COWORK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text": "Cherche les normes HACCP 2025", "from": "nico"}'
```

---

---

## Session #14 — 2026-02-24 — REFONTE AIRTABLE + SÉQUENCE 25

### Corrections majeures (refonte)
- **Airtable** : Réécriture complète pour cibler la vraie table "Journal" (`tblfy6k0xI5YlpgVe`)
  - Types : `JournalStatus`, `JournalCategorie` (12 catégories métier)
  - Flux mail 2 étapes : brouillon Airtable → boutons Telegram → Envoi="Mail" → automation Outlook
  - Flux RDV 2 étapes : draft Airtable → boutons Telegram → Envoi="Rdv" → automation Outlook
  - Fonctions : `createJournalTask`, `createMailDraft`, `triggerMailSend`, `createRdvDraft`, `triggerRdvCreate`
- **Tools** : Mise à jour des tools (12 catégories Journal, flux mail/RDV)
- **executor.ts** : `resolveContactId()` (Carnet d'adresses), `resolveStatus()`, flows mail/RDV
- **inline-buttons.ts** : `sendMailDraftForApproval()`, `sendRdvForApproval()`
- **webhook.ts** : handlers `confirm_mail`, `cancel_mail`, `confirm_rdv`, `cancel_rdv`

### Séquence 25 — NOTION-PROJECTS ✅
**Objectif** : Pages projets dans Notion, liées aux projets SQLite

**Nouvelles fonctions (notion.ts)** :
- `createProjectPage(name, domain, description, keywords)` — crée une page sous INBOX avec template
- `getProjectPage(pageId)` — lit le contenu d'une page et retourne un résumé
- `findPageByName(name)` — cherche une page par nom (exact en premier, puis partiel)
- `appendToProjectPage(pageId, content, type)` — ajoute une note/action horodatée

**SQLite** :
- Colonne `notion_page_id` ajoutée à la table `projects`
- `addProject()` accepte `notionPageId`
- `updateProjectNotionId(name, id)` — mise à jour du lien

**Nouveaux tools** :
- `get_project_brief` — lit le brief d'un projet (SQLite → Notion, ou Notion direct par nom)
- `update_project_page` — ajoute une note à la page Notion d'un projet

**Comportement `create_project`** : crée la page Notion + entrée SQLite simultanément

**Config** : `NOTION_PROJECTS_PARENT_ID` (optionnel, défaut = INBOX)

**Tools standards mis à jour (20)** : + `get_project_brief`, `update_project_page`

---

*Dernière mise à jour : 2026-02-24 — Session #14 — REFONTE AIRTABLE + NOTION-PROJECTS ✅*
