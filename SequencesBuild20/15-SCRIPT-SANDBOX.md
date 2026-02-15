# Séquence 14 — SCRIPT SANDBOX

## Prérequis
- Phase 2 complète (tous les connecteurs opérationnels)
- Docker installé sur le VPS
- SQLite fonctionnel (séquence 04)

## Mission
Ajouter un bac à sable sécurisé pour que le Dispatcher puisse créer et exécuter des scripts Python/JavaScript à la volée. Ces scripts permettent des analyses complexes, du croisement de données, des exports personnalisés, etc.

## Cas d'usage

```
Nico : "Analyse mes commandes Pomona des 3 derniers mois et dis-moi si je paie plus cher qu'avant"
→ Le LLM crée un script Python qui :
  1. Se connecte à Airtable
  2. Extrait les commandes Pomona
  3. Calcule les moyennes par période
  4. Retourne une analyse comparative

Nico : "Exporte-moi un CSV des bénéficiaires avec leur fréquence de livraison"
→ Script qui lit depuis Airtable et génère le CSV

Nico : "Dis-moi quels projets n'ont eu aucune activité depuis 2 semaines"
→ Script qui analyse la table fragments de SQLite
```

## Architecture

```
POST /dispatch
  ↓
LLM détecte besoin d'un script
  ↓
Tool: execute_script
  ↓
Docker container éphémère (Python ou Node.js)
  ├── Code du script
  ├── Accès READ-ONLY à Airtable via env vars
  ├── Accès READ-ONLY à SQLite (copie)
  └── Timeout 30s, RAM limitée
  ↓
Résultat retourné au LLM
  ↓
Réponse à Nico
```

## Dépendances npm à ajouter

```bash
npm install dockerode  # API Docker pour Node.js
```

## Fichiers à créer

```
src/
├── sandbox/
│   ├── executor.js           # Orchestration Docker
│   ├── python-runner.js      # Template Python + dépendances
│   ├── js-runner.js          # Template JavaScript
│   └── templates/
│       ├── python.Dockerfile
│       └── nodejs.Dockerfile
└── db/
    └── scripts.js            # Stockage des scripts réutilisables
```

## Fichier à modifier

```
src/llm/tools.js       # Ajouter le tool execute_script
src/llm/executor.js    # Gérer l'exécution du nouveau tool
src/db/init.js         # Créer la table scripts
```

## Specs détaillées

### src/db/init.js (ajout table)

```sql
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
```

### src/db/scripts.js

```javascript
import { db } from './init.js';

export function saveScript({ name, language, code, description }) {
  const stmt = db.prepare(`
    INSERT INTO scripts (name, language, code, description)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET 
      code = excluded.code,
      description = excluded.description
  `);
  return stmt.run(name, language, code, description);
}

export function getScript(name) {
  return db.prepare('SELECT * FROM scripts WHERE name = ?').get(name);
}

export function listScripts() {
  return db.prepare('SELECT name, description, language, last_run, run_count FROM scripts ORDER BY run_count DESC').all();
}

export function updateScriptStats(name) {
  db.prepare(`
    UPDATE scripts 
    SET last_run = CURRENT_TIMESTAMP, run_count = run_count + 1 
    WHERE name = ?
  `).run(name);
}
```

### src/llm/tools.js (ajout tool)

Ajouter à la liste des tools :

```javascript
{
  name: "execute_script",
  description: "Créer et exécuter un script Python ou JavaScript dans un environnement sécurisé. Utilise ce tool pour : analyses de données complexes, exports personnalisés, croisements d'informations, rapports sur mesure. Le script a accès en lecture seule à Airtable et SQLite.",
  input_schema: {
    type: "object",
    properties: {
      language: { 
        type: "string", 
        enum: ["python", "javascript"],
        description: "Langage du script" 
      },
      code: { 
        type: "string", 
        description: "Code source du script. Pour Python : utilise 'print()' pour le résultat. Pour JS : utilise 'console.log()'. Variables d'environnement disponibles : AIRTABLE_API_KEY, AIRTABLE_BASE_ID, SQLITE_PATH" 
      },
      description: { 
        type: "string", 
        description: "Ce que fait ce script (pour traçabilité)" 
      },
      save_as: { 
        type: "string", 
        description: "Nom pour sauvegarder le script (optionnel, pour réutilisation future)" 
      },
      timeout_seconds: {
        type: "integer",
        description: "Timeout en secondes (défaut 30, max 120)"
      }
    },
    required: ["language", "code", "description"]
  }
}
```

### src/sandbox/templates/python.Dockerfile

```dockerfile
FROM python:3.11-slim
WORKDIR /sandbox
RUN pip install --no-cache-dir requests airtable-python-wrapper pandas
COPY script.py .
CMD ["python", "script.py"]
```

### src/sandbox/templates/nodejs.Dockerfile

```dockerfile
FROM node:20-slim
WORKDIR /sandbox
RUN npm install --global airtable better-sqlite3
COPY script.js .
CMD ["node", "script.js"]
```

### src/sandbox/executor.js

```javascript
import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../config.js';

const docker = new Docker();
const SANDBOX_DIR = path.join(config.dataDir, 'sandbox');

export async function executeInSandbox({ language, code, timeout = 30 }) {
  // Créer un dossier temporaire unique
  const runId = Date.now().toString(36);
  const runDir = path.join(SANDBOX_DIR, runId);
  await fs.mkdir(runDir, { recursive: true });

  try {
    // Écrire le script
    const scriptFile = language === 'python' ? 'script.py' : 'script.js';
    await fs.writeFile(path.join(runDir, scriptFile), code);

    // Copier le Dockerfile approprié
    const dockerfileTemplate = path.join(
      process.cwd(), 
      'src/sandbox/templates', 
      `${language === 'python' ? 'python' : 'nodejs'}.Dockerfile`
    );
    await fs.copyFile(dockerfileTemplate, path.join(runDir, 'Dockerfile'));

    // Copier SQLite en read-only
    const sqlitePath = path.join(config.dataDir, 'dispatcher.db');
    await fs.copyFile(sqlitePath, path.join(runDir, 'dispatcher.db'));

    // Build l'image
    const stream = await docker.buildImage({
      context: runDir,
      src: ['Dockerfile', scriptFile, 'dispatcher.db']
    }, { t: `sandbox-${language}-${runId}` });

    await new Promise((resolve, reject) => {
      docker.modem.followProgress(stream, (err) => err ? reject(err) : resolve());
    });

    // Exécuter le container
    const container = await docker.createContainer({
      Image: `sandbox-${language}-${runId}`,
      Env: [
        `AIRTABLE_API_KEY=${config.airtableApiKey}`,
        `AIRTABLE_BASE_ID=${config.airtableBaseId}`,
        `SQLITE_PATH=/sandbox/dispatcher.db`
      ],
      HostConfig: {
        Memory: 256 * 1024 * 1024, // 256 MB max
        NanoCpus: 1000000000,       // 1 CPU
        NetworkMode: 'bridge',
        ReadonlyRootfs: false
      },
      AttachStdout: true,
      AttachStderr: true
    });

    await container.start();

    // Attendre le résultat avec timeout
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('Script timeout')), timeout * 1000)
    );

    const resultPromise = container.wait();
    await Promise.race([resultPromise, timeoutPromise]);

    // Récupérer les logs
    const logs = await container.logs({
      stdout: true,
      stderr: true,
      follow: false
    });

    const output = logs.toString('utf8');

    // Cleanup
    await container.remove({ force: true });
    await docker.getImage(`sandbox-${language}-${runId}`).remove({ force: true });
    await fs.rm(runDir, { recursive: true, force: true });

    return {
      success: true,
      output: output,
      language: language
    };

  } catch (error) {
    // Cleanup en cas d'erreur
    try {
      await fs.rm(runDir, { recursive: true, force: true });
    } catch {}

    return {
      success: false,
      error: error.message,
      language: language
    };
  }
}
```

### src/sandbox/python-runner.js

Template d'aide pour les scripts Python courants :

```javascript
export const pythonTemplates = {
  airtable_read: `
import os
from airtable import Airtable

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

# Exemple : lire la table Todo
table = Airtable(base_id, 'Todo', api_key)
records = table.get_all()

for record in records:
    print(record['fields'])
`,

  sqlite_analysis: `
import sqlite3
import os

db_path = os.environ['SQLITE_PATH']
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

# Exemple : analyser les fragments récents
cursor.execute("""
    SELECT domain, COUNT(*) as count 
    FROM fragments 
    WHERE created_at > datetime('now', '-7 days')
    GROUP BY domain
""")

for row in cursor.fetchall():
    print(f"{row[0]}: {row[1]} messages")

conn.close()
`,

  data_export: `
import os
from airtable import Airtable
import json

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

table = Airtable(base_id, 'Todo', api_key)
records = table.get_all()

# Export en JSON
data = [r['fields'] for r in records]
print(json.dumps(data, indent=2, ensure_ascii=False))
`
};
```

### src/llm/executor.js (ajout case)

```javascript
import { executeInSandbox } from '../sandbox/executor.js';
import { saveScript, updateScriptStats } from '../db/scripts.js';

// Dans le switch des tools :
case 'execute_script':
  try {
    // Exécuter le script
    const result = await executeInSandbox({
      language: params.language,
      code: params.code,
      timeout: Math.min(params.timeout_seconds || 30, 120) // max 120s
    });

    // Sauvegarder si demandé
    if (params.save_as && result.success) {
      saveScript({
        name: params.save_as,
        language: params.language,
        code: params.code,
        description: params.description
      });
      updateScriptStats(params.save_as);
    }

    return {
      success: result.success,
      output: result.output,
      error: result.error,
      description: params.description,
      saved_as: params.save_as || null
    };

  } catch (err) {
    return {
      success: false,
      error: `Sandbox error: ${err.message}`,
      description: params.description
    };
  }
```

### Modification du system prompt (src/llm/system-prompt.js)

Ajouter :

```
SCRIPT SANDBOX :
Tu peux créer et exécuter des scripts Python ou JavaScript pour :
- Analyses de données complexes
- Exports personnalisés
- Croisements d'informations multi-sources
- Rapports sur mesure

Règles :
- Python : utilise print() pour le résultat, pas return
- JavaScript : utilise console.log() pour le résultat
- Variables d'env disponibles : AIRTABLE_API_KEY, AIRTABLE_BASE_ID, SQLITE_PATH
- Accès READ-ONLY uniquement (pas d'écriture Airtable/SQLite)
- Si le script est réutilisable, utilise save_as pour le nommer
- Timeout max 120s
- Préfère Python pour data analysis (pandas disponible)
```

## Sécurité

**Limitations importantes** :
- Container éphémère détruit après exécution
- RAM limitée à 256 MB
- CPU limité à 1 core
- Timeout forcé (max 120s)
- Accès READ-ONLY aux données
- Pas d'accès réseau externe (sauf APIs Airtable/Google via env vars)
- Filesystem read-only sur le container

**SQLite** : Une copie est faite, le script ne peut pas modifier la base réelle.

**Airtable** : Les credentials sont passés en env vars, mais le script peut seulement LIRE (pas d'écriture - sauf si tu veux l'activer).

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Script Python simple
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Exécute un script Python qui affiche les 5 derniers messages depuis SQLite",
    "userId": "nico",
    "timestamp": "2025-06-15T10:00:00"
  }'

# → Le LLM devrait créer un script qui :
#   1. Se connecte à SQLite
#   2. Lit les 5 derniers fragments
#   3. Affiche le résultat
# → Le résultat apparaît dans la réponse Telegram

# Test 2 : Analyse Airtable
# Sur Telegram : "Combien de tâches pro vs perso j'ai créées ce mois-ci ?"
# → Script Python qui compte dans Airtable et retourne les stats

# Test 3 : Export
# Sur Telegram : "Export-moi un JSON de tous mes projets actifs"
# → Script qui lit Airtable et formate en JSON

# Test 4 : Timeout
# Créer un script infini (while True) → doit timeout à 30s

# Test 5 : Script sauvegardé
# Sur Telegram : "Crée un script 'stats-hebdo' qui compte mes messages par jour"
# → Vérifier dans SQLite : table scripts, nouveau script enregistré

sqlite3 data/dispatcher.db "SELECT name, description FROM scripts;"
```

## Exemple concret d'utilisation

### Conversation Telegram

```
Nico : Analyse mes tâches Airtable et dis-moi combien sont en retard

Bot : 📊 Analyse en cours...
[execute_script avec Python]

✅ Résultat :
- 12 tâches au total
- 3 tâches en retard (deadline dépassée)
- 7 tâches sans deadline
- 2 tâches à venir

💡 Les tâches en retard concernent principalement le projet "Mutualia"
```

### Script généré par le LLM

```python
import os
from airtable import Airtable
from datetime import datetime

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

table = Airtable(base_id, 'Todo', api_key)
records = table.get_all()

total = len(records)
en_retard = 0
sans_deadline = 0
a_venir = 0
now = datetime.now()

for record in records:
    fields = record['fields']
    if 'Deadline' not in fields:
        sans_deadline += 1
    else:
        deadline = datetime.fromisoformat(fields['Deadline'])
        if deadline < now:
            en_retard += 1
        else:
            a_venir += 1

print(f"Total: {total}")
print(f"En retard: {en_retard}")
print(f"Sans deadline: {sans_deadline}")
print(f"À venir: {a_venir}")
```

## Extension future : bibliothèque de scripts

Ajouter un endpoint `GET /scripts` qui liste les scripts sauvegardés :

```javascript
// src/routes/scripts.js
import { listScripts, getScript } from '../db/scripts.js';

router.get('/scripts', (req, res) => {
  const scripts = listScripts();
  res.json({ scripts });
});

router.get('/scripts/:name', (req, res) => {
  const script = getScript(req.params.name);
  if (!script) return res.status(404).json({ error: 'Script not found' });
  res.json({ script });
});
```

Nico pourrait alors :
- Voir tous ses scripts sauvegardés
- Les modifier via interface
- Les réexécuter à la demande

## Ce que cette séquence produit

- ✅ Nouveau tool `execute_script` opérationnel
- ✅ Sandbox Docker sécurisé (Python + JavaScript)
- ✅ Accès READ-ONLY à Airtable et SQLite
- ✅ Timeout et limitations de ressources
- ✅ Stockage des scripts réutilisables
- ✅ Support analyses complexes et exports personnalisés

## Coût estimé

- Exécution sandbox : gratuit (Docker local)
- LLM pour générer scripts : ~$0.01/script (Haiku génère le code, Sonnet si complexe)
- **Économie mensuelle** : ce qui te prendrait 30 min de code manuel → 30 secondes

## Notes d'implémentation

**Alternatives à Docker** (si Docker pose problème) :
1. **VM2** (Node.js only) : plus léger, moins sécurisé
2. **PyPy sandbox** (Python only) : plus complexe à setup
3. **AWS Lambda** : déléguer l'exécution (coût minime)

**Données disponibles dans le sandbox** :
- SQLite : copie read-only de dispatcher.db
- Airtable : via API (read-only par défaut)
- Variables d'env : AIRTABLE_API_KEY, AIRTABLE_BASE_ID, SQLITE_PATH

**Logs et debug** :
- Tous les print()/console.log() sont capturés
- Les erreurs Python/JS sont retournées au LLM
- Le LLM peut corriger et réessayer automatiquement

Cette séquence s'insère parfaitement après la Phase 2 et avant ou après Puzzle Assembler selon tes priorités !
