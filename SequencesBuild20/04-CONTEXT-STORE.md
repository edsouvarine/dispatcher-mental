# Séquence 04 — CONTEXT STORE (SQLite)

## Prérequis
- Séquence 02b terminée (LLM + tools + boucle agentic fonctionnels)
- Séquence 03 terminée (Telegram opérationnel, optionnel mais recommandé)

## Mission
Ajouter une base SQLite pour stocker l'historique des messages et fournir le contexte au LLM. Chaque message envoyé est sauvegardé. Les 15 derniers messages sont injectés dans le prompt pour que le LLM puisse faire des liens.

## Dépendance npm à ajouter

```bash
npm install better-sqlite3
```

## Fichiers à créer

```
src/
└── db/
    ├── init.js           # Création des tables au démarrage
    ├── fragments.js      # CRUD fragments (messages)
    ├── projects.js       # CRUD projets actifs
    └── reminders.js      # CRUD rappels
```

```
src/
└── llm/
    └── context-builder.js  # Construit le contexte pour le prompt LLM
```

## Fichiers à modifier

```
src/index.js              # Appeler init() au démarrage
src/routes/dispatch.js    # Injecter le contexte + sauvegarder le fragment
```

## Specs détaillées

### src/db/init.js

Au démarrage du service, créer les tables si elles n'existent pas :

```sql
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
  name TEXT NOT NULL,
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
```

Pré-remplir les projets actifs (pro ET perso) :

```sql
INSERT OR IGNORE INTO projects (name, domain, description, keywords) VALUES
('Portage repas', 'pro', 'Service de portage quotidien', '["portage","livraison","bénéficiaires"]'),
('Restauration scolaire', 'pro', 'Cantine scolaire', '["scolaire","école","cantine","enfants"]'),
('Mutualia', 'pro', 'Projets avec Fondation Mutualia', '["mutualia","fondation","évaluation"]'),
('Santé', 'perso', 'RDV médicaux et suivi santé', '["médecin","dentiste","santé","rdv","kiné"]'),
('Maison', 'perso', 'Organisation maison et courses', '["maison","travaux","courses","ménage"]');
```

Le fichier SQLite est stocké dans `/app/data/dispatcher.db` (volume Docker).

### src/db/fragments.js

```javascript
// Fonctions exportées :
saveFragment({ userId, messageText, parsedIntent, actionsTaken, domain, linkedProject })
getRecentFragments(userId, limit = 15)  // dernières 24h, max 15
getLastFragmentDate(projectName)        // pour les heartbeats (séquence 15)
```

### src/db/projects.js

```javascript
// Fonctions exportées :
getActiveProjects()  // WHERE status = 'actif'
addProject({ name, domain, description, keywords })
```

### src/db/reminders.js

```javascript
// Fonctions exportées :
addReminder({ userId, message, triggerAt, context, fragmentId })
getPendingReminders()  // WHERE trigger_at <= NOW() AND sent = FALSE
markReminderSent(id)
```

### src/llm/context-builder.js

Fonction `buildContext(userId)` qui retourne un string à injecter dans le prompt :

```javascript
import { getRecentFragments } from '../db/fragments.js';
import { getActiveProjects } from '../db/projects.js';
import { getPendingReminders } from '../db/reminders.js';

export function buildContext(userId) {
  const fragments = getRecentFragments(userId, 15);
  const projects = getActiveProjects();
  const reminders = getPendingReminders();

  // Extraire les projets mentionnés récemment
  const recentProjects = [...new Set(
    fragments
      .filter(f => f.linked_project)
      .map(f => f.linked_project)
  )];

  return `
## Contexte actuel
Date et heure : ${new Date().toISOString()}

### Dernières interactions (chronologique)
${fragments.map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  const actionSummary = actions.map(a => `${a.tool}(${JSON.stringify(a.params).substring(0, 80)})`).join(', ');
  return `- [${f.created_at}] "${f.message_text}" → ${actionSummary || 'aucune action'}${f.domain ? ` (${f.domain})` : ''}${f.linked_project ? ` [Projet: ${f.linked_project}]` : ''}`;
}).join('\n') || 'Aucune interaction récente.'}

### Projets actifs
${projects.map(p =>
  `- ${p.name} (${p.domain}) : ${p.description}`
).join('\n') || 'Aucun projet actif.'}

### Projets mentionnés récemment
${recentProjects.join(', ') || 'Aucun'}

### Rappels en attente
${reminders.map(r =>
  `- ${r.message} (prévu : ${r.trigger_at})`
).join('\n') || 'Aucun rappel en attente.'}

### Bases Notion disponibles (perso)
inbox, journal, idees, lectures, objectifs, courses, sante
`;
}
```

### Modification de src/routes/dispatch.js

Le flux devient :
1. Récupérer le contexte : `const context = buildContext(userId)`
2. Construire le message complet : `context + "\n\n## Nouveau message\n" + message`
3. Lancer la boucle agentic avec ce message enrichi
4. Après la boucle, sauvegarder le fragment dans SQLite :
   ```javascript
   saveFragment({
     userId,
     messageText: message,
     parsedIntent: JSON.stringify(allActions.map(a => a.tool)),
     actionsTaken: JSON.stringify(allActions),
     domain: allActions[0]?.params?.domain || 'ambiguous',
     linkedProject: allActions.find(a => a.params?.project)?.params?.project || null
   });
   ```
5. Retourner `{ reply, actions }`

### Modification de src/index.js

Au démarrage, avant de lancer Express :
```javascript
import { initDatabase } from './db/init.js';
initDatabase();
```

## Test de validation

```bash
docker compose up -d --build

# Message 1
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Vérifier stock barquettes","userId":"nico","timestamp":"2025-06-15T10:00:00"}'

# Message 2
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Commander chez Pomona si besoin","userId":"nico","timestamp":"2025-06-15T10:15:00"}'

# Message 3 (perso)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Acheter du lait","userId":"nico","timestamp":"2025-06-15T10:20:00"}'

# Vérifier la base
sqlite3 data/dispatcher.db "SELECT id, message_text, domain, created_at FROM fragments ORDER BY created_at DESC LIMIT 5;"
# → 3 lignes avec les messages envoyés (2 pro, 1 perso)

# Vérifier les projets
sqlite3 data/dispatcher.db "SELECT name, domain FROM projects;"
# → 5 projets (3 pro + 2 perso)
```

Le message 2 doit avoir accès au contexte du message 1 dans le prompt envoyé au LLM. Vérifier dans les logs que le contexte est bien injecté.

## Ce que la séquence suivante attend
- Chaque message est stocké dans SQLite (table fragments)
- Les 15 derniers messages sont injectés dans le prompt LLM
- Les projets actifs (pro + perso) sont listés dans le contexte
- Les bases Notion disponibles sont mentionnées dans le contexte
- La table reminders existe (sera utilisée par la séquence 05)
- `getLastFragmentDate()` est exportée (sera utilisée par la séquence 15)
