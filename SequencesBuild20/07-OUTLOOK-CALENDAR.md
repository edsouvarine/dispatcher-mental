# Séquence 07 — OUTLOOK CALENDAR (pro)

## Prérequis
- Phase 1 complète
- Séquence 06 terminée (Airtable opérationnel)
- App Azure AD enregistrée (voir étape préalable)
- Credentials MS Graph dans .env

## Mission
Connecter le tool `create_event` (domain="pro") à Outlook Calendar via Microsoft Graph. Quand Nico dit "appeler Pomona vendredi 10h", un événement apparaît dans son calendrier Outlook.

## Étape préalable manuelle

Enregistrer une app dans Azure AD :
1. Aller sur https://portal.azure.com → Azure Active Directory → App registrations
2. New registration → nom : "Dispatcher Mental"
3. Redirect URI : `http://localhost:3100/auth/callback` (pour le flow initial)
4. Copier Application (client) ID → `MS_GRAPH_CLIENT_ID`
5. Copier Directory (tenant) ID → `MS_GRAPH_TENANT_ID`
6. Certificates & secrets → New client secret → copier la valeur → `MS_GRAPH_CLIENT_SECRET`
7. API permissions → ajouter :
   - `Calendars.ReadWrite`
   - `Mail.ReadWrite` (pour la séquence suivante)
   - `offline_access`
8. Grant admin consent

**Option alternative :** Device code flow (plus simple, pas besoin de redirect URI).

## Dépendances npm à ajouter

```bash
npm install @azure/msal-node
```

## Fichiers à créer

```
src/
└── connectors/
    ├── msgraph-auth.js       # Gestion tokens OAuth2 Microsoft
    └── msgraph-calendar.js   # Création d'événements Outlook
```

## Fichier à modifier

```
src/llm/executor.js    # Router create_event domain="pro" vers Outlook
```

## Specs détaillées

### src/connectors/msgraph-auth.js

Gestion du token OAuth2 Microsoft Graph :
- Authentification via client credentials ou device code flow
- Stockage du token (en mémoire + refresh automatique)
- Fonction `getAccessToken()` qui retourne un token valide

```javascript
import * as msal from '@azure/msal-node';
import { config } from '../config.js';

const msalConfig = {
  auth: {
    clientId: config.msGraphClientId,
    clientSecret: config.msGraphClientSecret,
    authority: `https://login.microsoftonline.com/${config.msGraphTenantId}`
  }
};

const cca = new msal.ConfidentialClientApplication(msalConfig);

export async function getAccessToken() {
  const result = await cca.acquireTokenByClientCredential({
    scopes: ['https://graph.microsoft.com/.default']
  });
  return result.accessToken;
}
```

**Note :** Le client credentials flow accède aux calendriers au nom de l'app, pas de l'utilisateur. Pour accéder au calendrier de Nico spécifiquement, il faudra soit :
- Utiliser delegated permissions (device code flow + refresh token)
- Ou spécifier l'userId dans l'URL de l'API Graph

Adapter selon le setup Azure.

### src/connectors/msgraph-calendar.js

```javascript
import { getAccessToken } from './msgraph-auth.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

export async function createOutlookEvent({ title, start, end, type, reminderMinutes }) {
  const token = await getAccessToken();

  // Construire l'objet événement MS Graph
  const event = {
    subject: title,
    start: {
      dateTime: start,
      timeZone: 'Europe/Paris'
    },
    end: {
      dateTime: end,
      timeZone: 'Europe/Paris'
    },
    reminderMinutesBeforeStart: reminderMinutes || 15,
    categories: type ? [type] : []
  };

  const response = await fetch(`${GRAPH_BASE}/me/events`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(event)
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Outlook Calendar error: ${error.error?.message || response.status}`);
  }

  const result = await response.json();
  return { id: result.id, subject: result.subject, start: result.start };
}
```

### Modification de src/llm/executor.js

Ajouter le routing pour `create_event` :

```javascript
case 'create_event':
  // Résoudre les dates
  const startDate = resolveDate(`${params.date} ${params.time || '10:00'}`);
  const duration = params.duration_minutes || 30;
  const endDate = dayjs(startDate).add(duration, 'minute').toISOString();

  if (params.domain === 'pro') {
    const result = await createOutlookEvent({
      title: params.title,
      start: startDate,
      end: endDate,
      type: params.type,
      reminderMinutes: 15
    });
    return { success: true, calendar: 'outlook', ...result };
  } else {
    // Google Calendar → sera connecté en séquence 09
    console.log('[MOCK] Google Calendar event:', params);
    return { success: true, calendar: 'google_mock' };
  }
```

## Test de validation

```bash
docker compose up -d --build

# Test via curl
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Réunion équipe cuisine lundi 14h","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → actions contient create_event avec domain="pro"
# → Vérifier dans Outlook : événement "Réunion équipe cuisine" lundi 14h

# Test via Telegram
# Envoyer : "Appeler Pomona mercredi 10h"
# → Vérifier dans Outlook : événement créé

# Test que le perso ne va PAS dans Outlook
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"RDV dentiste jeudi 15h","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → actions contient create_event avec domain="perso"
# → Doit être en mock (pas dans Outlook)
# → Logs : [MOCK] Google Calendar event
```

## Ce que la séquence suivante attend
- `create_event` + domain="pro" crée un vrai événement Outlook
- `create_event` + domain="perso" est en mock (sera connecté en séquence 09)
- `msgraph-auth.js` fournit un token valide (réutilisé par la séquence 08)
- `resolveDate()` dans `utils/dates.js` gère les expressions courantes
