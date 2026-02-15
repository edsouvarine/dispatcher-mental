// Templates et helpers pour les scripts Python

export const pythonTemplates = {
  airtable_read: `import os
import requests

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

url = f"https://api.airtable.com/v0/{base_id}/Todo"
headers = {"Authorization": f"Bearer {api_key}"}

response = requests.get(url, headers=headers)
data = response.json()

for record in data.get('records', []):
    fields = record.get('fields', {})
    print(f"- {fields.get('Titre', 'Sans titre')}")
`,

  sqlite_analysis: `import sqlite3
import os

db_path = os.environ['SQLITE_PATH']
conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
cursor = conn.cursor()

# Analyser les fragments récents
cursor.execute("""
    SELECT domain, COUNT(*) as count 
    FROM fragments 
    WHERE created_at > datetime('now', '-7 days')
    GROUP BY domain
""")

print("📊 Activité des 7 derniers jours :")
for row in cursor.fetchall():
    print(f"  {row['domain']}: {row['count']} messages")

conn.close()
`,

  data_export: `import os
import requests
import json

base_id = os.environ['AIRTABLE_BASE_ID']
api_key = os.environ['AIRTABLE_API_KEY']

url = f"https://api.airtable.com/v0/{base_id}/Todo"
headers = {"Authorization": f"Bearer {api_key}"}

data = []
offset = None

while True:
    params = {}
    if offset:
        params['offset'] = offset
    
    response = requests.get(url, headers=headers, params=params)
    result = response.json()
    
    for record in result.get('records', []):
        data.append(record['fields'])
    
    offset = result.get('offset')
    if not offset:
        break

# Export en JSON
print(json.dumps(data, indent=2, ensure_ascii=False))
print(f"\\n📦 {len(data)} enregistrements exportés")
`,

  project_stats: `import sqlite3
import os

db_path = os.environ['SQLITE_PATH']
conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
cursor = conn.cursor()

# Statistiques par projet
cursor.execute("""
    SELECT 
        linked_project,
        domain,
        COUNT(*) as count,
        MAX(created_at) as last_activity
    FROM fragments 
    WHERE linked_project IS NOT NULL
      AND created_at > datetime('now', '-30 days')
    GROUP BY linked_project
    ORDER BY count DESC
""")

print("📁 Projets actifs (30 derniers jours) :")
for row in cursor.fetchall():
    print(f"  {row['linked_project']} ({row['domain']}): {row['count']} messages, dernier: {row['last_activity']}")

# Projets sans activité récente
cursor.execute("""
    SELECT name, domain, description 
    FROM projects 
    WHERE name NOT IN (
        SELECT DISTINCT linked_project 
        FROM fragments 
        WHERE created_at > datetime('now', '-14 days')
    )
""")

inactive = cursor.fetchall()
if inactive:
    print(f"\\n😴 Projets sans activité depuis 14 jours ({len(inactive)}):")
    for row in inactive:
        print(f"  - {row['name']} ({row['domain']})")

conn.close()
`
};

export function generatePythonScript(purpose: string): string {
  return `# Script généré automatiquement
# Objectif: ${purpose}

import os
import json

# Variables d'environnement disponibles
AIRTABLE_API_KEY = os.environ.get('AIRTABLE_API_KEY')
AIRTABLE_BASE_ID = os.environ.get('AIRTABLE_BASE_ID')
SQLITE_PATH = os.environ.get('SQLITE_PATH')

# Votre code ici
${purpose.includes('Airtable') ? pythonTemplates.airtable_read.split('\\n').slice(0, 5).join('\\n') : ''}

print("✅ Script exécuté avec succès")
`;
}
