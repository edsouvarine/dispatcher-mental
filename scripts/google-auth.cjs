#!/usr/bin/env node
/**
 * Google OAuth — Génère l'URL d'autorisation
 * Le dispatcher (port 3100) capture le code automatiquement
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const REDIRECT_URI = 'http://localhost:3100/auth/google/callback';
const ENV_FILE = path.join(__dirname, '..', '.env');

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly'
].join(' ');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(r => rl.question(q, r));

async function main() {
  console.log('\n╔══════════════════════════════════════╗');
  console.log('║   Google OAuth — Configuration       ║');
  console.log('╚══════════════════════════════════════╝\n');

  const clientId     = await ask('Client ID     : ');
  const clientSecret = await ask('Client Secret : ');

  if (!clientId || !clientSecret) {
    console.error('❌ Client ID et Client Secret requis');
    process.exit(1);
  }

  const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    response_type: 'code'
  });

  console.log('\n👉 Ouvre cette URL dans ton navigateur :\n');
  console.log(authUrl.toString());
  console.log('\n⏳ Après autorisation, copie le CODE affiché sur http://localhost:3100/auth/google/callback');
  console.log('   puis reviens ici et colle-le.\n');

  const code = await ask('Code : ');
  rl.close();

  if (!code.trim()) {
    console.error('❌ Code vide');
    process.exit(1);
  }

  console.log('\nÉchange du code contre un refresh token...');

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: code.trim(),
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code'
  }).toString();

  const tokenData = await new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'oauth2.googleapis.com',
      path: '/token',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          const result = JSON.parse(data);
          if (result.error) reject(new Error(result.error_description || result.error));
          else resolve(result);
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });

  if (!tokenData.refresh_token) {
    console.error('\n⚠️  Pas de refresh_token.');
    console.error('   → Va sur https://myaccount.google.com/permissions');
    console.error('   → Révoque l\'accès "Dispatcher Mental"');
    console.error('   → Relance ce script\n');
    process.exit(1);
  }

  // Mettre à jour le .env
  let env = fs.readFileSync(ENV_FILE, 'utf8');
  const updates = {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REFRESH_TOKEN: tokenData.refresh_token
  };

  for (const [key, value] of Object.entries(updates)) {
    if (new RegExp(`^${key}=`, 'm').test(env)) {
      env = env.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);
    } else {
      env += `\n${key}=${value}`;
    }
  }
  fs.writeFileSync(ENV_FILE, env);

  console.log('\n✅ .env mis à jour !');
  console.log(`   GOOGLE_CLIENT_ID     ✓`);
  console.log(`   GOOGLE_CLIENT_SECRET ✓`);
  console.log(`   GOOGLE_REFRESH_TOKEN ✓`);
  console.log('\n📦 Redémarre le dispatcher :');
  console.log('   docker compose restart dispatcher-mental\n');
}

main().catch(err => {
  console.error('\n❌', err.message);
  process.exit(1);
});
