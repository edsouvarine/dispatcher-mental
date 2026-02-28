# Configuration OAuth - Microsoft & Google

> Guide pour passer les connecteurs Outlook et Gmail en mode RÉEL

---

## Microsoft Graph (Outlook + Calendar Pro)

### 1. Créer une App dans Azure AD

1. Aller sur [Azure Portal](https://portal.azure.com) → Azure Active Directory → App registrations
2. Cliquer sur **New registration**
3. Remplir :
   - **Name** : `Dispatcher Mental`
   - **Supported account types** : Accounts in this organizational directory only
   - **Redirect URI** : `http://localhost:3100/auth/microsoft/callback` (Web)
4. Cliquer sur **Register**

### 2. Noter les identifiants

Dans la page **Overview** :
- **Application (client) ID** → `MS_GRAPH_CLIENT_ID`
- **Directory (tenant) ID** → `MS_GRAPH_TENANT_ID`

### 3. Créer un secret client

1. Aller sur **Certificates & secrets**
2. **New client secret**
3. Description : `Dispatcher Secret`
4. Expires : 24 months
5. Copier la **Value** (disparaît après refresh) → `MS_GRAPH_CLIENT_SECRET`

### 4. Configurer les permissions API

Aller sur **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated permissions** :

| Permission | Usage |
|------------|-------|
| `Calendars.ReadWrite` | Créer et lire les événements |
| `Mail.ReadWrite` | Lire et créer des brouillons |
| `User.Read` | Profil utilisateur |

Cliquer sur **Grant admin consent** (nécessite droits admin).

### 5. Obtenir le token (Flow OAuth)

Utiliser le script fourni :

```bash
cd ~/projets/workflow2.0
node scripts/get-microsoft-token.js
```

Ou manuellement :

```bash
# 1. Ouvrir dans le navigateur :
https://login.microsoftonline.com/{TENANT_ID}/oauth2/v2.0/authorize?
  client_id={CLIENT_ID}
  &response_type=code
  &redirect_uri=http://localhost:3100/auth/microsoft/callback
  &scope=Calendars.ReadWrite Mail.ReadWrite User.Read offline_access

# 2. Copier le "code" dans l'URL de retour

# 3. Échanger contre un token :
curl -X POST https://login.microsoftonline.com/{TENANT_ID}/oauth2/v2.0/token \
  -d "client_id={CLIENT_ID}" \
  -d "client_secret={CLIENT_SECRET}" \
  -d "code={CODE}" \
  -d "redirect_uri=http://localhost:3100/auth/microsoft/callback" \
  -d "grant_type=authorization_code"
```

Le `refresh_token` dans la réponse est à sauvegarder (mais Microsoft utilise le client credentials flow aussi, voir ci-dessous).

### 6. Mode Client Credentials (recommandé pour serveur)

Pour un bot qui tourne sans interaction utilisateur, utiliser le **Client Credentials Flow** :

```bash
curl -X POST https://login.microsoftonline.com/{TENANT_ID}/oauth2/v2.0/token \
  -d "client_id={CLIENT_ID}" \
  -d "client_secret={CLIENT_SECRET}" \
  -d "scope=https://graph.microsoft.com/.default" \
  -d "grant_type=client_credentials"
```

Le token d'accès dure 1 heure. L'application doit gérer le renouvellement.

---

## Google (Gmail + Calendar Perso)

### 1. Créer un projet Google Cloud

1. Aller sur [Google Cloud Console](https://console.cloud.google.com)
2. Créer un nouveau projet : `Dispatcher Mental`
3. Activer les APIs :
   - **Gmail API**
   - **Google Calendar API**

### 2. Créer les identifiants OAuth

1. Aller sur **APIs & Services** → **Credentials**
2. **Create credentials** → **OAuth client ID**
3. Configurer l'écran de consentement :
   - User Type : **External**
   - App name : `Dispatcher Mental`
   - User support email : votre email
   - Scopes : `.../auth/gmail.compose`, `.../auth/gmail.readonly`, `.../auth/calendar.events`
4. Créer le client ID :
   - Application type : **Web application**
   - Name : `Dispatcher Mental Web`
   - Redirect URI : `http://localhost:3100/auth/google/callback`
5. Noter :
   - **Client ID** → `GOOGLE_CLIENT_ID`
   - **Client Secret** → `GOOGLE_CLIENT_SECRET`

### 3. Obtenir le Refresh Token

Utiliser le script fourni :

```bash
cd ~/projets/workflow2.0
node scripts/get-google-token.js
```

Ou manuellement :

```bash
# 1. Ouvrir dans le navigateur :
https://accounts.google.com/o/oauth2/v2/auth?
  client_id={CLIENT_ID}
  &redirect_uri=http://localhost:3100/auth/google/callback
  &scope=https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events
  &access_type=offline
  &prompt=consent
  &response_type=code

# 2. Copier le "code" dans l'URL de retour

# 3. Échanger contre un refresh token :
curl -X POST https://oauth2.googleapis.com/token \
  -d "client_id={CLIENT_ID}" \
  -d "client_secret={CLIENT_SECRET}" \
  -d "code={CODE}" \
  -d "redirect_uri=http://localhost:3100/auth/google/callback" \
  -d "grant_type=authorization_code"
```

La réponse contient le `refresh_token` (sauvegarder précieusement) → `GOOGLE_REFRESH_TOKEN`

> ⚠️ **Important** : Le `refresh_token` n'est retourné qu'une fois (première autorisation). Si perdu, révoquer l'accès dans [Account Settings](https://myaccount.google.com/permissions) et recommencer.

---

## Mise à jour du .env

```bash
# Microsoft
MS_GRAPH_CLIENT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
MS_GRAPH_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
MS_GRAPH_TENANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

# Google
GOOGLE_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
GOOGLE_REFRESH_TOKEN=1//xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Redémarrer le service :

```bash
docker compose restart
```

---

## Vérification

### Test Outlook

```bash
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Qu est-ce que j ai aujourd hui dans mon agenda pro ?","userId":"nico"}'
```

Attendu : le bot utilise `read_calendar(domain=pro)` et lit depuis Outlook.

### Test Gmail

```bash
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Montre-moi mes mails perso non lus","userId":"nico"}'
```

Attendu : le bot utilise `read_emails(domain=perso, filter=unread)` et lit depuis Gmail.

---

## Dépannage

| Erreur | Cause | Solution |
|--------|-------|----------|
| `invalid_client` | Mauvais Client ID/Secret | Vérifier dans Azure/Google Console |
| `invalid_grant` | Code expiré ou réutilisé | Regénérer un nouveau code |
| `unauthorized_client` | URI de redirection non autorisée | Ajouter l'URI dans les settings |
| `insufficient permissions` | Scopes manquants | Vérifier les permissions API |
| Token non renouvelé | Refresh token révoqué | Révoquer et réautoriser |

---

## Ressources

- [Microsoft Graph Auth](https://docs.microsoft.com/en-us/graph/auth/)
- [Google OAuth2](https://developers.google.com/identity/protocols/oauth2)
- [Google Gmail Scopes](https://developers.google.com/gmail/api/auth/scopes)
