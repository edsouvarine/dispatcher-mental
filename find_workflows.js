const fs = require('fs');
const buf = fs.readFileSync('/home/node/.n8n/database.sqlite');
const str = buf.toString('utf8');

// Chercher les IDs de workflows
const workflowMatches = str.match(/"id"\s*:\s*"([a-f0-9-]+)"/g);
const nameMatches = str.match(/"name"\s*:\s*"([^"]+)"/g);
const activeMatches = str.match(/"active"\s*:\s*(true|false)/g);

console.log('Workflows trouvés:');
if (workflowMatches) {
  workflowMatches.slice(0, 10).forEach((m, i) => {
    const id = m.match(/"id"\s*:\s*"([a-f0-9-]+)"/)?.[1];
    const name = nameMatches?.[i]?.match(/"name"\s*:\s*"([^"]+)"/)?.[1] || 'Unknown';
    const active = activeMatches?.[i]?.match(/"active"\s*:\s*(true|false)/)?.[1] || 'unknown';
    console.log(`- ID: ${id} | Name: ${name} | Active: ${active}`);
  });
} else {
  console.log('Aucun workflow trouvé');
}
