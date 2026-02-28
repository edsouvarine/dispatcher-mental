#!/usr/bin/env node
/**
 * Script d'aide pour obtenir un Microsoft Access Token
 * Usage: node scripts/get-microsoft-token.js
 */

const https = require('https');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (prompt) => new Promise(resolve => rl.question(prompt, resolve));

const REDIRECT_URI = 'http://localhost:3100/auth/microsoft/callback';
const SCOPES = [
  'Calendars.ReadWrite',
  'Mail.ReadWrite',
  'User.Read',
  'offline_access'
].join(' ');

async function main() {
  console.log('=== Configuration Microsoft OAuth ===\n');
  
  const clientId = await question('Entrez votre MS_GRAPH_CLIENT_ID: ');
  const clientSecret = await question('Entrez votre MS_GRAPH_CLIENT_SECRET: ');
  const tenantId = await question('Entrez votre MS_GRAPH_TENANT_ID (ou "common"): ');
  
  if (!clientId || !clientSecret || !tenantId) {
    console.error('❌ Tous les champs sont requis');
    process.exit(1);
  }

  // Construire l'URL d'autorisation
  const authUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?` + new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    response_type: 'code'
  }).toString();

  console.log('\n1. Ouvrez cette URL dans votre navigateur :');
  console.log(authUrl);
  console.log('\n2. Autorisez l\'application');
  console.log('3. Copiez le "code" dans l\'URL de redirection');
  
  const code = await question('\nEntrez le code: ');
  
  if (!code) {
    console.error('❌ Code requis');
    process.exit(1);
  }

  console.log('\nÉchange du code contre un token...');

  // Échanger le code contre un token
  const postData = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: code,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code'
  }).toString();

  const options = {
    hostname: 'login.microsoftonline.com',
    path: `/${tenantId}/oauth2/v2.0/token`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const result = JSON.parse(data);
          if (result.error) {
            console.error('❌ Erreur:', result.error_description || result.error);
            reject(new Error(result.error));
          } else {
            console.log('\n✅ Token obtenu avec succès !\n');
            console.log('=== À ajouter dans votre .env ===');
            console.log(`MS_GRAPH_CLIENT_ID=${clientId}`);
            console.log(`MS_GRAPH_CLIENT_SECRET=${clientSecret}`);
            console.log(`MS_GRAPH_TENANT_ID=${tenantId}`);
            console.log('\nRefresh Token:', result.refresh_token ? result.refresh_token.substring(0, 30) + '...' : 'NON FOURNI');
            console.log('Access Token:', result.access_token?.substring(0, 30) + '...');
            console.log('Expires in:', result.expires_in, 'seconds');
            resolve(result);
          }
        } catch (err) {
          reject(err);
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

main()
  .then(() => {
    rl.close();
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Erreur:', err.message);
    rl.close();
    process.exit(1);
  });
