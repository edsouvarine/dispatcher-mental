#!/usr/bin/env node
/**
 * Script d'aide pour obtenir un Google Refresh Token
 * Usage: node scripts/get-google-token.js
 */

const http = require('http');
const https = require('https');
const url = require('url');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (prompt) => new Promise(resolve => rl.question(prompt, resolve));

const REDIRECT_URI = 'http://localhost:3100/auth/google/callback';
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events'
].join(' ');

async function main() {
  console.log('=== Configuration Google OAuth ===\n');
  
  const clientId = await question('Entrez votre GOOGLE_CLIENT_ID: ');
  const clientSecret = await question('Entrez votre GOOGLE_CLIENT_SECRET: ');
  
  if (!clientId || !clientSecret) {
    console.error('❌ Client ID et Client Secret requis');
    process.exit(1);
  }

  // Construire l'URL d'autorisation
  const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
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
    hostname: 'oauth2.googleapis.com',
    path: '/token',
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
            console.log(`GOOGLE_CLIENT_ID=${clientId}`);
            console.log(`GOOGLE_CLIENT_SECRET=${clientSecret}`);
            console.log(`GOOGLE_REFRESH_TOKEN=${result.refresh_token || "NON FOURNI - Déjà autorisé ?"}`);
            console.log('\nAccess Token (temporaire):', result.access_token?.substring(0, 20) + '...');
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
