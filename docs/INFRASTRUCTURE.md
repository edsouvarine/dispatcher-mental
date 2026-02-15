# Infrastructure — Dispatcher Mental
> Dernière mise à jour : 2026-02-14
> Auteur : session de debug Claude Code

---

## Conteneurs Docker

```
workflow20_dispatcher-network  (172.20.0.0/16)
│
├── dispatcher-mental   → 172.20.0.2  :3100   (dispatcher-core, Node.js)
├── dispatcher-caddy    → 172.20.0.3  :80/:443 (reverse proxy HTTPS)
├── remote-kimi         → 172.20.0.4  :3200   (service Kimi, partagé)
└── dispatcher-n8n      → 172.20.0.10 :5678   (n8n, interne uniquement)
```

> `dispatcher-n8n` n'est PAS exposé publiquement — il passe par Caddy.

---

## Domaine & IP

```
Domaine   →  nicolascarlatine.duckdns.org
IP fixe   →  116.203.140.53
Provider  →  DuckDNS (mise à jour via duckdns-update.sh)
```

---

## n8n

### Accès UI
```
URL       →  https://nicolascarlatine.duckdns.org
Login     →  admin
Password  →  dispatcher123
```

### API
```
Endpoint  →  http://172.20.0.10:5678/api/v1/
API Key   →  n8n_api_8133020547f99ee53b5ad1907dcc2177
Header    →  X-N8N-API-KEY: <api_key>
```

### Clé de chiffrement des credentials
```
Fichier   →  /home/node/.n8n/config  (dans le volume workflow20_n8n_data)
Clé       →  tWzWZxAJaCAK0SHlB6snr/Nhu23y40zb
⚠️  Cette clé chiffre TOUS les credentials stockés en base.
    Ne jamais la perdre. Ne jamais remplacer le volume sans la conserver.
```

### Compte utilisateur n8n
```
Email     →  nicolas.hervoche@gmail.com
User ID   →  ea37d416-2820-44f4-903b-1697f252c3be
Project   →  NmOKPCtb4SaIxTDM  (personal project)
```

---

## Credentials n8n (Telegram)

### Credential 1 — Dispatcher Bot
```
ID en base  →  TY0eOgLzaJh4jWvl
Nom n8n     →  "Telegram account"
Bot name    →  @Dispatchflow_bot
Bot ID      →  8534898131
Token       →  8534898131:AAFIP1EHZb4hlod8w5gqiDwgnU15oZljRiQ
Utilisé par →  workflow "Dispatcher Mental - Telegram Gateway"
```

### Credential 2 — Kimi Monitor Bot
```
ID en base  →  MH3mcO1LpjY4NJIM
Nom n8n     →  "Telegram account 2"
Bot name    →  @Kimi_monitor_bot
Bot ID      →  8344860419
Token       →  8344860419:AAFYL82RXWz34u78eHIkBqvv1VeK2yDc5wA
Utilisé par →  workflow "Kimi Monitor - Gateway"
```

---

## Workflows n8n

### Dispatcher Mental — Telegram Gateway
```
ID          →  OFD0dRBXdVBGv8zh
Statut      →  actif
Webhook URL →  https://nicolascarlatine.duckdns.org/webhook/telegram-webhook/webhook
webhookId   →  telegram-webhook
Credential  →  TY0eOgLzaJh4jWvl  (@Dispatchflow_bot)
Appelle     →  http://dispatcher-core:3100/webhook/telegram
Chat ID     →  8339818254  (utilisateur autorisé)
```

### Kimi Monitor — Gateway
```
ID          →  mmT1WXr8xPsTddYh
Statut      →  actif
Webhook URL →  https://nicolascarlatine.duckdns.org/webhook/kimi-telegram-webhook/webhook
webhookId   →  kimi-telegram-webhook
Credential  →  MH3mcO1LpjY4NJIM  (@Kimi_monitor_bot)
Appelle     →  http://remote-kimi:3200/webhook  (messages texte)
             →  http://remote-kimi:3200/callback (boutons inline)
```

---

## dispatcher-core (dispatcher-mental)

```
Port      →  3100
Endpoint  →  POST /webhook/telegram   ← reçoit depuis n8n
Endpoint  →  GET  /health
Réponse   →  { success: true, data: { reply: "..." } }
Env file  →  /home/dev/projets/workflow2.0/.env
```

---

## Volume n8n

```
Nom Docker  →  workflow20_n8n_data
Contenu     →  /home/node/.n8n/
              ├── database.sqlite   (base principale)
              ├── config            (clé de chiffrement)
              └── ...
```

---

## ⚠️ Erreurs classiques — NE PAS REPRODUIRE

### 1. Modifier active=1 directement en SQL
```
❌ MAUVAIS  →  sqlite3: UPDATE workflow_entity SET active=1 WHERE ...
✅ BON      →  API n8n: POST /api/v1/workflows/{id}/activate
```
Quand on passe par SQL, n8n NE recharge pas le routing en mémoire.
Le webhook_entity peut être à jour mais n8n ignore le webhook → 404.

### 2. Importer un workflow avec des IDs de credentials fixes (1, 2...)
```
❌ MAUVAIS  →  "credentials": { "telegramApi": { "id": "1" } }
✅ BON      →  "credentials": { "telegramApi": { "id": "TY0eOgLzaJh4jWvl" } }
```
Les IDs dans le JSON de workflow DOIVENT correspondre aux IDs réels
dans credentials_entity. Vérifier via :
  sqlite3: SELECT id, name FROM credentials_entity;

### 3. Activer un workflow via n8n quand Telegram a un problème DNS
```
Symptôme  →  "Bad Request: bad webhook: Failed to resolve host: Temporary failure in name resolution"
Fix       →  Attendre 30-60s et réessayer, OU utiliser :
             curl "https://api.telegram.org/bot{TOKEN}/setWebhook
                   ?url={WEBHOOK_URL}&ip_address=116.203.140.53"
```

### 4. Redémarrer n8n sans purger les WAL SQLite
```
❌ MAUVAIS  →  docker stop n8n && cp new.sqlite database.sqlite && docker start n8n
✅ BON      →  docker stop n8n
               rm -f database.sqlite-wal database.sqlite-shm
               docker start n8n
```

### 5. Confondre l'URL webhook n8n
```
❌  /webhook/telegram-webhook          (ancienne format — 404)
✅  /webhook/telegram-webhook/webhook  (format actuel n8n 2.7+)
```

---

## Procédure : re-créer un workflow depuis zéro

```bash
# 1. Récupérer l'API key depuis la DB
docker run --rm -v workflow20_n8n_data:/data alpine sh -c \
  "apk add -q sqlite; sqlite3 /data/database.sqlite 'SELECT apiKey FROM user_api_keys;'"

# 2. Vérifier les credential IDs réels
docker run --rm -v workflow20_n8n_data:/data alpine sh -c \
  "apk add -q sqlite; sqlite3 /data/database.sqlite 'SELECT id, name FROM credentials_entity;'"

# 3. Créer le workflow (sans le champ "active")
curl -X POST "http://172.20.0.10:5678/api/v1/workflows" \
  -H "X-N8N-API-KEY: <api_key>" \
  -H "Content-Type: application/json" \
  -d @workflow.json

# 4. Activer (n8n gère l'enregistrement Telegram automatiquement)
curl -X POST "http://172.20.0.10:5678/api/v1/workflows/<id>/activate" \
  -H "X-N8N-API-KEY: <api_key>"

# 5. Vérifier
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

---

## Procédure : vérifier l'état complet du système

```bash
# Containers
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

# Workflows actifs en DB
docker run --rm -v workflow20_n8n_data:/data alpine sh -c \
  "apk add -q sqlite; sqlite3 /data/database.sqlite 'SELECT name, active FROM workflow_entity;'"

# Webhooks enregistrés en mémoire n8n
docker run --rm -v workflow20_n8n_data:/data alpine sh -c \
  "apk add -q sqlite; sqlite3 /data/database.sqlite 'SELECT webhookPath, workflowId FROM webhook_entity;'"

# Webhook Dispatcher (Telegram)
curl "https://api.telegram.org/bot8534898131:AAFIP1EHZb4hlod8w5gqiDwgnU15oZljRiQ/getWebhookInfo"

# Webhook Kimi (Telegram)
curl "https://api.telegram.org/bot8344860419:AAFYL82RXWz34u78eHIkBqvv1VeK2yDc5wA/getWebhookInfo"

# Health dispatcher-core
curl http://localhost:3100/health
```
