# 📊 Progression du Build - Dispatcher Mental v2.0

> Fichier de suivi de l'implémentation des séquences SequenceBuild20
> Dernière mise à jour : 2026-02-14

---

## 🎯 Statut Global

```
[████████████████████░░░░░░░░░░░░░░░░░░░░] 55% (12/22 séquences)
```

**Phase 1** (Core) : 🟡 Partiellement complète  
**Phase 2** (Connecteurs écriture) : ✅ Complète  
**Phase 3** (Intelligence) : 🟡 Partiellement complète  
**Phase 4** (Mémoire & Proactivité) : ❌ Non commencée  
**Phase 5** (Connecteurs lecture + Autonomie) : ❌ Non commencée  

---

## ✅ Séquences Complétées

| # | Séquence | Fichier | Statut | Date | Notes |
|---|----------|---------|--------|------|-------|
| 00 | BOOTSTRAP | `00-BOOTSTRAP.md` | ✅ | - | TypeScript, Docker, config Zod |
| 01 | SQUELETTE | `01-SQUELETTE.md` | ✅ | - | Express, /webhook/telegram, /health |
| 02 | LLM-TOOLS | `02-LLM-TOOLS.md` | 🟡 | - | 7/10 tools implémentés (manque create_project, add_to_notion, search_notion) |
| 03 | GATEWAY-TELEGRAM | `03-GATEWAY-TELEGRAM.md` | ✅ | - | Workflow n8n opérationnel |
| 04 | CONTEXT-STORE | `04-CONTEXT-STORE.md` | ✅ | - | SQLite + fragments + projets |
| 05 | RAPPELS | `05-RAPPELS.md` | ✅ | - | Cron 5min + envoi Telegram |
| 06 | AIRTABLE | `06-AIRTABLE.md` | ✅ | - | Écriture tâches/notes (lecture TODO) |
| 07 | OUTLOOK-CALENDAR | `07-OUTLOOK-CALENDAR.md` | ✅ | - | Création événements |
| 08 | OUTLOOK-MAIL | `08-OUTLOOK-MAIL.md` | ✅ | - | Brouillons mails (lecture TODO) |
| 09 | GOOGLE-CALENDAR | `09-GOOGLE-CALENDAR.md` | ✅ | - | Création événements |
| 10 | GMAIL | `10-GMAIL.md` | ✅ | - | Brouillons mails (lecture TODO) |
| 11 | PUZZLE-ASSEMBLER | `11-PUZZLE-ASSEMBLER.md` | 🟡 | - | Services créés, contexte enrichi |
| 12 | ROUTING-MODELE | `12-ROUTING-MODELE.md` | ✅ | - | Haiku/Sonnet selon complexité |
| 13 | SYNTHESE | `13-SYNTHESE.md` | ✅ | - | Cron 19h quotidien |

---

## 🚧 Séquences en Cours / À Faire

### 🔴 CRITIQUES (Bloquant pour la suite)

| # | Séquence | Priorité | Dépendances | Estimation |
|---|----------|----------|-------------|------------|
| 02b | BOUCLE-AGENTIC | 🔴 Haute | 02 | 4h |
| 06b | NOTION | 🔴 Haute | 02b | 3h |

### 🟡 IMPORTANTES

| # | Séquence | Priorité | Dépendances | Estimation |
|---|----------|----------|-------------|------------|
| 14 | MEMOIRE-PERSISTANTE | 🟡 Moyenne | 13 | 3h |
| 15 | HEARTBEATS | 🟡 Moyenne | 14 | 3h |
| 17 | LECTURE-TACHES | 🟡 Moyenne | 06, 06b | 4h |

### 🟢 OPTIONNELLES (Nice to have)

| # | Séquence | Priorité | Dépendances | Estimation |
|---|----------|----------|-------------|------------|
| 18 | LECTURE-CALENDRIER | 🟢 Basse | 07, 09 | 2h |
| 08b | LECTURE-EMAILS | 🟢 Basse | 08, 10 | 3h |
| 19 | RECHERCHE-WEB | 🟢 Basse | 02b | 2h |
| 20 | BRIEFING-MATIN | 🟢 Basse | 15, 17 | 2h |

---

## 📋 Détails par Séquence

### 02b - BOUCLE AGENTIC 🔴

**Objectif** : Transformer le flux "un tour" en boucle multi-tours (max 5)

**Fichiers concernés** :
- `src/routes/dispatch.ts` → Refonte majeure
- `src/routes/webhook.ts` → Refonte majeure  
- `src/llm/executor.ts` → Ajouter `executeSingleTool()` exportable
- `src/llm/client.ts` → Accepter tableau de messages

**Points clés** :
- [ ] Le LLM doit recevoir les résultats des tools
- [ ] Possibilité d'enchaîner plusieurs tools
- [ ] Sécurité anti-boucle infinie (MAX_TURNS = 5)
- [ ] Compatibilité avec l'existant

**Tests de validation** :
```bash
# Test multi-tours
curl -X POST http://localhost:3100/dispatch \
  -d '{"message":"Crée une tâche Pomona et rappelle-moi demain","userId":"nico"}'
# Doit montrer "Tour agentic #1" puis "Tour agentic #2" dans les logs
```

---

### 06b - NOTION 🔴

**Objectif** : Connecteur Notion pour le second cerveau perso (7 bases)

**Fichiers à créer** :
- `src/connectors/notion.ts` (nouveau)
- Maj `src/llm/tools.ts` (ajout add_to_notion, search_notion)
- Maj `src/llm/executor.ts` (cas Notion)

**Variables d'environnement nécessaires** :
```env
NOTION_API_KEY=ntn_...
NOTION_DB_INBOX=...
NOTION_DB_JOURNAL=...
NOTION_DB_IDEES=...
NOTION_DB_LECTURES=...
NOTION_DB_OBJECTIFS=...
NOTION_DB_COURSES=...
NOTION_DB_SANTE=...
```

**Bases Notion à créer** (structure dans la séquence) :
1. inbox - Captures rapides
2. journal - Réflexions quotidiennes
3. idees - Idées à explorer
4. lectures - Articles/livres/podcasts
5. objectifs - Suivi objectifs
6. courses - Liste courses
7. sante - RDV médicaux

---

### 14 - MÉMOIRE PERSISTANTE 🟡

**Objectif** : Compression multi-échelles (daily → weekly → monthly)

**Fichiers à créer/modifier** :
- `src/db/init.ts` → Table `summaries`
- `src/db/summaries.ts` (nouveau)
- `src/cron/memory-compressor.ts` (nouveau)
- Maj `src/cron/daily-synthesis.ts` → Sauvegarder en base
- Maj `src/llm/context-builder.ts` → Injecter mémoire long terme

**Tables SQL** :
```sql
CREATE TABLE summaries (
  id INTEGER PRIMARY KEY,
  type TEXT CHECK(type IN ('daily', 'weekly', 'monthly')),
  period_start DATE,
  period_end DATE,
  content TEXT,
  fragment_count INTEGER,
  projects_mentioned TEXT
);
```

---

### 15 - HEARTBEATS 🟡

**Objectif** : Alertes proactives (projets inactifs, rappels retard)

**Fichiers à créer/modifier** :
- `src/db/init.ts` → Table `heartbeat_log`
- `src/db/heartbeat-log.ts` (nouveau)
- `src/cron/heartbeat.ts` (nouveau)
- Maj `src/index.ts` → Lancer heartbeat

**Anti-spam** : cooldown par type d'alerte (24-72h)

---

### 17 - LECTURE TÂCHES 🟡

**Objectif** : Tools `read_tasks` + `update_task` pour Airtable et Notion

**Fichiers concernés** :
- `src/llm/tools.ts` → Ajout read_tasks, update_task
- `src/llm/executor.ts` → Routing Airtable/Notion
- `src/connectors/airtable.ts` → Ajout getTasks, updateTask
- `src/connectors/notion.ts` → Ajout getNotionTasks, updateNotionPage

---

## 🔑 Accès Nécessaires

### Déjà configurés (à vérifier) ✅
- [ ] `ANTHROPIC_API_KEY` - Clé API Claude
- [ ] `TELEGRAM_BOT_TOKEN` - Bot Telegram
- [ ] `TELEGRAM_CHAT_ID` - ID chat Telegram
- [ ] `AIRTABLE_API_KEY` - Clé API Airtable
- [ ] `AIRTABLE_BASE_ID` - ID base Airtable
- [ ] `MS_GRAPH_CLIENT_ID` - Azure App ID
- [ ] `MS_GRAPH_CLIENT_SECRET` - Azure Secret
- [ ] `MS_GRAPH_TENANT_ID` - Azure Tenant
- [ ] `GOOGLE_CLIENT_ID` - Google OAuth
- [ ] `GOOGLE_CLIENT_SECRET` - Google OAuth
- [ ] `GOOGLE_REFRESH_TOKEN` - Token refresh Google

### À créer pour les nouvelles séquences 🔧

**Pour Notion (06b)** :
- [ ] `NOTION_API_KEY` - Intégration Notion (https://www.notion.so/my-integrations)
- [ ] IDs des 7 bases Notion (à créer puis récupérer)

**Pour Recherche Web (19)** - Optionnel :
- [ ] `BRAVE_SEARCH_API_KEY` - https://brave.com/search/api/ (plan Free)

---

## 🧪 Tests de Validation Globaux

Après chaque séquence, exécuter :

```bash
# 1. Build
docker compose build

# 2. Démarrage
docker compose up -d

# 3. Health check
curl http://localhost:3100/health

# 4. Test webhook
curl -X POST http://localhost:3100/webhook/telegram \
  -H "Content-Type: application/json" \
  -d '{"text":"Test","from":"nico"}'

# 5. Vérification logs
docker compose logs --tail 50 dispatcher-core
```

---

## 📝 Journal de Construction

### 2026-02-14 - Analyse initiale
- ✅ Analyse complète du code existant
- ✅ Identification des écarts avec SequenceBuild20
- ✅ Création fichier PROGRESS.md
- 🎯 Prochaine étape : Implémentation 02b (Boucle Agentic)

### [À compléter après chaque séquence]

---

## 🎯 Roadmap Recommandée

### Phase A : Fondations (Cette semaine)
1. **02b** - Boucle Agentic (4h) → Débloque tout le reste
2. **06b** - Connecteur Notion (3h) → Second cerveau fonctionnel

### Phase B : Intelligence (Semaine prochaine)
3. **17** - Lecture/MàJ tâches (4h) → Cycle de vie complet
4. **14** - Mémoire persistante (3h) → Contexte long terme
5. **15** - Heartbeats (3h) → Proactivité

### Phase C : Features avancées (Plus tard)
6. **19** - Recherche web (2h)
7. **20** - Briefing matin (2h)
8. **18, 08b** - Lecture calendrier/mails (3-4h)

**Total Phase A+B** : ~17h de développement  
**Total complet** : ~25h

---

## ⚠️ Points d'Attention

1. **Boucle Agentic** : Changement architectural majeur - bien tester la rétrocompatibilité
2. **Notion** : Nécessite création des 7 bases avec les bonnes propriétés
3. **Mémoire** : Attention au budget tokens (~2000 max de contexte)
4. **Heartbeats** : Risque de spam - bien configurer les cooldowns

---

*Ce fichier est mis à jour après chaque session de développement*
