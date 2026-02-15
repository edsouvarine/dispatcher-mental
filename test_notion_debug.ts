import { CONFIG } from './src/config/index.js';

const NOTION_API_BASE = 'https://api.notion.com/v1';

console.log("=== Debug API Notion ===\n");
console.log("API Key présente:", CONFIG.notionApiKey ? "Oui (" + CONFIG.notionApiKey?.substring(0, 10) + "...)" : "Non");
console.log("\nBases configurées:");
console.log("  Inbox:", CONFIG.notionDatabases.inbox);
console.log("  Idées:", CONFIG.notionDatabases.idees);

// Test 1: Vérifier l'accès à l'API
console.log("\n=== Test 1: Vérifier l'utilisateur ===");
try {
  const response = await fetch(`${NOTION_API_BASE}/users/me`, {
    headers: {
      'Authorization': `Bearer ${CONFIG.notionApiKey}`,
      'Notion-Version': '2022-06-28'
    }
  });
  
  if (response.ok) {
    const data = await response.json() as any;
    console.log("✅ API accessible");
    console.log("   Nom:", data.name);
    console.log("   Type:", data.type);
  } else {
    console.log("❌ Erreur API:", response.status);
    const error = await response.json();
    console.log("  ", error);
  }
} catch (err) {
  console.log("❌ Erreur:", err.message);
}

// Test 2: Lister les bases accessibles
console.log("\n=== Test 2: Bases accessibles ===");
try {
  const response = await fetch(`${NOTION_API_BASE}/search`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.notionApiKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      filter: { value: 'database', property: 'object' }
    })
  });
  
  if (response.ok) {
    const data = await response.json() as any;
    console.log("✅ Bases trouvées:", data.results?.length || 0);
    
    if (data.results?.length > 0) {
      console.log("\n   Liste des bases accessibles:");
      data.results.forEach((db: any, i: number) => {
        const title = db.title?.[0]?.text?.content || 'Sans titre';
        console.log(`   ${i + 1}. "${title}"`);
        console.log(`      ID: ${db.id}`);
      });
      
      console.log("\n   ⚠️  COMPARAISON:");
      console.log("   Ton ID Inbox:", CONFIG.notionDatabases.inbox);
      const matchingDb = data.results.find((db: any) => db.id.replace(/-/g, '') === CONFIG.notionDatabases.inbox);
      if (matchingDb) {
        console.log("   ✅ ID correspond à:", matchingDb.title?.[0]?.text?.content);
      } else {
        console.log("   ❌ Aucune base ne correspond à ton ID Inbox");
      }
    } else {
      console.log("   ⚠️  Aucune base accessible - Vérifie les permissions!");
    }
  } else {
    console.log("❌ Erreur:", response.status);
    const error = await response.json();
    console.log("   ", JSON.stringify(error, null, 2));
  }
} catch (err) {
  console.log("❌ Erreur:", err.message);
}
