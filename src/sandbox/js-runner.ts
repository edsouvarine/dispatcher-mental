// Templates et helpers pour les scripts JavaScript

export const jsTemplates = {
  airtable_read: `const Airtable = require('airtable');

const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY })
  .base(process.env.AIRTABLE_BASE_ID);

base('Todo').select({
  maxRecords: 10,
  view: 'Grid view'
}).firstPage((err, records) => {
  if (err) {
    console.error('Error:', err);
    return;
  }
  
  records.forEach(record => {
    console.log('-', record.get('Titre') || 'Sans titre');
  });
});
`,

  sqlite_analysis: `const Database = require('better-sqlite3');

const db = new Database(process.env.SQLITE_PATH);

// Analyser les fragments récents
const rows = db.prepare(\`
  SELECT domain, COUNT(*) as count 
  FROM fragments 
  WHERE created_at > datetime('now', '-7 days')
  GROUP BY domain
\`).all();

console.log('📊 Activité des 7 derniers jours :');
rows.forEach(row => {
  console.log(\`  \${row.domain}: \${row.count} messages\`);
});

db.close();
`,

  data_export: `const Airtable = require('airtable');

const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY })
  .base(process.env.AIRTABLE_BASE_ID);

const records = [];

base('Todo').select()
  .eachPage((pageRecords, fetchNextPage) => {
    pageRecords.forEach(record => {
      records.push(record.fields);
    });
    fetchNextPage();
  }, (err) => {
    if (err) {
      console.error('Error:', err);
      return;
    }
    
    console.log(JSON.stringify(records, null, 2));
    console.log(\`\\n📦 \${records.length} enregistrements exportés\`);
  });
`,

  project_stats: `const Database = require('better-sqlite3');

const db = new Database(process.env.SQLITE_PATH);

// Statistiques par projet
const activeProjects = db.prepare(\`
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
\`).all();

console.log('📁 Projets actifs (30 derniers jours) :');
activeProjects.forEach(row => {
  console.log(\`  \${row.linked_project} (\${row.domain}): \${row.count} messages\`);
});

// Projets sans activité récente
const inactive = db.prepare(\`
  SELECT name, domain, description 
  FROM projects 
  WHERE name NOT IN (
    SELECT DISTINCT linked_project 
    FROM fragments 
    WHERE created_at > datetime('now', '-14 days')
  )
\`).all();

if (inactive.length > 0) {
  console.log(\`\\n😴 Projets sans activité depuis 14 jours (\${inactive.length}):\`);
  inactive.forEach(row => {
    console.log(\`  - \${row.name} (\${row.domain})\`);
  });
}

db.close();
`
};

export function generateJSScript(purpose: string): string {
  return `// Script généré automatiquement
// Objectif: ${purpose}

// Variables d'environnement disponibles
const AIRTABLE_API_KEY = process.env.AIRTABLE_API_KEY;
const AIRTABLE_BASE_ID = process.env.AIRTABLE_BASE_ID;
const SQLITE_PATH = process.env.SQLITE_PATH;

// Votre code ici
${purpose.includes('Airtable') ? jsTemplates.airtable_read.split('\\n').slice(0, 3).join('\\n') : ''}

console.log('✅ Script exécuté avec succès');
`;
}
