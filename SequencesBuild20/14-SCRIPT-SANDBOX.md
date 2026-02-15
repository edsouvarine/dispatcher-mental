# Séquence 14 — SCRIPT SANDBOX

## Statut : ✅ COMPLÉTÉE

> Implémentation : 2026-02-15
> Permet l'exécution de scripts Python/JavaScript dans un environnement Docker sécurisé

---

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

---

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

---

## Fichiers créés/modifiés

### Nouveaux fichiers

```
src/
├── sandbox/
│   ├── executor.ts           # Orchestration Docker
│   ├── python-runner.ts      # Templates Python
│   ├── js-runner.ts          # Templates JavaScript
│   └── templates/
│       ├── python.Dockerfile
│       └── nodejs.Dockerfile
└── db/
    └── scripts.ts            # Stockage des scripts réutilisables
```

### Fichiers modifiés

```
src/db/init.ts         # Ajout table scripts
src/llm/tools.ts       # Ajout tool execute_script
src/llm/executor.ts    # Gestion du tool execute_script
src/llm/system-prompt.ts  # Instructions SCRIPT SANDBOX
```

---

## Tool `execute_script`

```typescript
{
  name: "execute_script",
  description: "Créer et exécuter un script Python ou JavaScript dans un environnement sécurisé...",
  input_schema: {
    properties: {
      language: { enum: ["python", "javascript"] },
      code: { type: "string" },
      description: { type: "string" },
      save_as: { type: "string" },  // optionnel
      timeout_seconds: { type: "integer" }  // max 120
    },
    required: ["language", "code", "description"]
  }
}
```

---

## Sécurité

| Limite | Valeur |
|--------|--------|
| RAM | 256 MB |
| CPU | 1 core |
| Timeout | 30s (max 120s) |
| Filesystem | Container éphémère, détruit après exécution |
| SQLite | Copie read-only |
| Airtable | Accès via env vars (read-only recommandé) |

---

## Variables d'environnement disponibles dans le sandbox

```bash
AIRTABLE_API_KEY
AIRTABLE_BASE_ID
SQLITE_PATH
NOTION_API_KEY
```

---

## Templates disponibles

### Python
- `airtable_read` : Lire des données depuis Airtable
- `sqlite_analysis` : Analyser les fragments SQLite
- `data_export` : Exporter des données en JSON
- `project_stats` : Statistiques par projet

### JavaScript
- Mêmes fonctionnalités avec Node.js

---

## Exemples d'utilisation

### Analyse de données
```python
import os
import requests

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

url = f"https://api.airtable.com/v0/{base_id}/Todo"
headers = {"Authorization": f"Bearer {api_key}"}

response = requests.get(url, headers=headers)
data = response.json()

# Analyse...
print(f"Total: {len(data['records'])} tâches")
```

### Statistiques SQLite
```python
import sqlite3
import os

db_path = os.environ['SQLITE_PATH']
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

cursor.execute("""
  SELECT domain, COUNT(*) 
  FROM fragments 
  WHERE created_at > datetime('now', '-7 days')
  GROUP BY domain
""")

for row in cursor.fetchall():
    print(f"{row[0]}: {row[1]} messages")
```

---

## Sauvegarde des scripts

Si `save_as` est fourni, le script est sauvegardé dans SQLite :

```sql
SELECT name, description, language, run_count 
FROM scripts 
ORDER BY run_count DESC;
```

---

## Fallback sans Docker

Si Docker n'est pas disponible, le système bascule automatiquement sur l'exécution locale (moins sécurisée mais fonctionnelle).

---

## Tests de validation

```bash
# TypeScript compile sans erreur
npm run typecheck

# Build réussit
npm run build

# Test d'exécution (avec Docker)
curl -X POST http://localhost:3100/webhook/telegram \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Exécute un script Python qui compte mes tâches dans Airtable",
    "from": "test-user"
  }'
```

---

## Prochaines améliorations possibles

1. **Bibliothèque de scripts** : Endpoint GET /scripts pour lister et réexécuter
2. **Édition de scripts** : Interface pour modifier les scripts sauvegardés
3. **Scripts planifiés** : Exécution automatique (cron) des scripts sauvegardés
4. **Export formats** : Support CSV, Excel en plus de JSON

---

*Séquence implémentée le 2026-02-15*
