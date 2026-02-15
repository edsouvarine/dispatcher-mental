import { addToNotion, searchNotion, isNotionConfigured } from './src/connectors/notion.js';

console.log("=== Test Connecteur Notion ===\n");

// Vérifier la configuration
console.log("1. Vérification config:");
console.log("   Notion configuré:", isNotionConfigured());

// Test ajout dans Inbox
console.log("\n2. Test add_to_notion (Inbox):");
const result1 = await addToNotion({
  database: 'inbox',
  title: 'Test API Notion - Idée incroyable',
  content: 'Ceci est un test de connexion à l\'API Notion',
  tags: ['test', 'api'],
  priority: 'haute'
});
console.log("   Résultat:", JSON.stringify(result1, null, 2));

// Test ajout dans Idées
console.log("\n3. Test add_to_notion (Idées):");
const result2 = await addToNotion({
  database: 'idees',
  title: 'Créer une app de méditation guidée',
  tags: ['app', 'santé', 'mindfulness']
});
console.log("   Résultat:", JSON.stringify(result2, null, 2));

// Test recherche
console.log("\n4. Test search_notion:");
const result3 = await searchNotion({
  query: 'méditation',
  database: 'all',
  limit: 5
});
console.log("   Résultat:", JSON.stringify(result3, null, 2));

console.log("\n=== Fin des tests ===");
