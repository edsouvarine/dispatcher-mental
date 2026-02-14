#!/usr/bin/env node
/**
 * Script de setup Airtable
 * Vérifie la connexion et guide la création des tables
 */

import fetch from 'node-fetch';
import { config } from '../src/config.js';

const AIRTABLE_API = 'https://api.airtable.com/v0';
const BASE_ID = config.airtableBaseId;
const API_KEY = config.airtableApiKey;

async function apiRequest(endpoint, options = {}) {
  const url = `${AIRTABLE_API}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(`${response.status}: ${JSON.stringify(error)}`);
  }
  
  return response.json();
}

async function listTables() {
  try {
    // Essayer l'API Metadata (beta)
    const response = await fetch(`https://api.airtable.com/v0/meta/bases/${BASE_ID}/tables`, {
      headers: { 'Authorization': `Bearer ${API_KEY}` }
    });
    
    if (response.ok) {
      const data = await response.json();
      return data.tables || [];
    }
    
    return [];
  } catch (err) {
    return [];
  }
}

async function checkTableExists(tableName) {
  try {
    await apiRequest(`/${BASE_ID}/${encodeURIComponent(tableName)}?maxRecords=1`);
    return true;
  } catch (err) {
    if (err.message.includes('404') || err.message.includes('Table not found')) {
      return false;
    }
    throw err;
  }
}

async function testConnection() {
  console.log('🔌 Test de connexion à Airtable...');
  console.log(`   Base ID: ${BASE_ID}`);
  
  try {
    const tables = await listTables();
    console.log(`   ✅ Connexion réussie`);
    if (tables.length > 0) {
      console.log(`   📊 Tables trouvées: ${tables.map(t => t.name).join(', ')}`);
    }
    return true;
  } catch (err) {
    console.error(`   ❌ Erreur: ${err.message}`);
    return false;
  }
}

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('   SETUP AIRTABLE - Dispatcher Mental');
  console.log('═══════════════════════════════════════\n');
  
  // 1. Test connexion
  const connected = await testConnection();
  if (!connected) {
    console.log('\n❌ Vérifiez votre AIRTABLE_API_KEY et AIRTABLE_BASE_ID dans .env');
    process.exit(1);
  }
  
  // 2. Vérifier les tables
  const requiredTables = ['Todo', 'Notes', 'Projets'];
  const missingTables = [];
  
  for (const tableName of requiredTables) {
    const exists = await checkTableExists(tableName);
    if (exists) {
      console.log(`✅ Table "${tableName}" trouvée`);
    } else {
      console.log(`❌ Table "${tableName}" manquante`);
      missingTables.push(tableName);
    }
  }
  
  // 3. Si tables manquantes, afficher instructions
  if (missingTables.length > 0) {
    console.log('\n⚠️  CREATION MANUELLE REQUISE');
    console.log(`\nAllez sur: https://airtable.com/${BASE_ID}`);
    console.log('\nCréez ces tables:');
    
    console.log('\n📋 Table "Todo":');
    console.log('   - Titre (Single line text) *obligatoire*');
    console.log('   - Projet (Single line text)');
    console.log('   - Priorité (Single select: haute, moyenne, basse)');
    console.log('   - Deadline (Date)');
    console.log('   - Domaine (Single select: pro, perso) *défaut: pro*');
    console.log('   - Statut (Single select: à faire, en cours, fait) *défaut: à faire*');
    console.log('   - Source (Single line text)');
    
    console.log('\n📋 Table "Notes":');
    console.log('   - Contenu (Long text) *obligatoire*');
    console.log('   - Catégorie (Single select: idee, reflexion, reference, projet)');
    console.log('   - Domaine (Single select: pro, perso) *défaut: pro*');
    console.log('   - Projet lié (Single line text)');
    console.log('   - Source (Single line text)');
    
    console.log('\n📋 Table "Projets":');
    console.log('   - Nom (Single line text) *obligatoire*');
    console.log('   - Domaine (Single select: pro, perso)');
    console.log('   - Description (Long text)');
    console.log('   - Mots-clés (Single line text)');
    console.log('   - Statut (Single select: actif, en pause, terminé) *défaut: actif*');
    
    console.log('\n4. Remplissez "Projets" avec:');
    console.log('   - Portage repas (pro)');
    console.log('   - Restauration scolaire (pro)');
    console.log('   - Mutualia (pro)');
    
    console.log('\n5. Relancez: node scripts/setup-airtable.js');
    
  } else {
    // 4. Test final - créer un record
    console.log('\n✅ Toutes les tables existent !');
    console.log('\n🧪 Test de création d\'une tâche...');
    
    try {
      await apiRequest(`/${BASE_ID}/Todo`, {
        method: 'POST',
        body: JSON.stringify({
          fields: {
            Titre: '✅ Dispatcher Mental configuré !',
            Domaine: 'pro',
            Statut: 'à faire',
            Source: 'setup-script'
          }
        })
      });
      console.log('   ✅ Test réussi - Tâche créée dans Airtable !');
    } catch (err) {
      console.log(`   ❌ Erreur: ${err.message}`);
    }
  }
  
  console.log('\n═══════════════════════════════════════');
}

main().catch(err => {
  console.error('Erreur:', err);
  process.exit(1);
});
