# SÃ©quence 09 â€” GOOGLE CALENDAR (perso)

## PrÃ©requis
- Phase 1 complÃ¨te
- SÃ©quence 07 terminÃ©e (le routing dans executor.js existe)
- Credentials Google dans .env

## Mission
Connecter le tool `create_event` (domain="perso") Ã  Google Calendar. Remplacer le mock par un vrai appel.

## Ã‰tape prÃ©alable manuelle

Configurer les credentials Google :
1. Aller sur https://console.cloud.google.com
2. CrÃ©er un projet (ou utiliser un existant)
3. Activer "Google Calendar API"
4. Credentials â†’ Create OAuth 2.0 Client ID
   - Type : Desktop app (ou Web app avec redirect localhost)
   - Copier Client ID â†’ `GOOGLE_CLIENT_ID`
   - Copier Client Secret â†’ `GOOGLE_CLIENT_SECRET`
5. Obtenir le refresh token :
   - Utiliser le OAuth 2.0 Playground (https://developers.google.com/oauthplayground)
   - Ou un script local qui fait le flow authorize â†’ callback â†’ refresh token
   - Scope : `https://www.googleapis.com/auth/calendar.events`
   - Copier le refresh token â†’ `GOOGLE_REFRESH_TOKEN`

## DÃ©pendances npm Ã  ajouter

```bash
npm install googleapis
```

## Fichiers Ã  crÃ©er

```
src/
â””â”€â”€ connectors/
    â”œâ”€â”€ google-auth.js       # Gestion tokens OAuth2 Google
    â””â”€â”€ google-calendar.js   # CrÃ©ation d'Ã©vÃ©nements Google Calendar
```

## Fichier Ã  modifier

```
src/llm/executor.js    # Remplacer le mock perso par Google Calendar
```

## Specs dÃ©taillÃ©es

### src/connectors/google-auth.js

```javascript
import { google } from 'googleapis';
import { config } from '../config.js';

const oauth2Client = new google.auth.OAuth2(
  config.googleClientId,
  config.googleClientSecret
);

oauth2Client.setCredentials({
  refresh_token: config.googleRefreshToken
});

// Le token d'accÃ¨s se rafraÃ®chit automatiquement via le refresh token

export { oauth2Client };
```

### src/connectors/google-calendar.js

```javascript
import { google } from 'googleapis';
import { oauth2Client } from './google-auth.js';

const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

export async function createGoogleEvent({ title, start, end, type, reminderMinutes }) {
  const event = {
    summary: title,
    start: {
      dateTime: start,
      timeZone: 'Europe/Paris'
    },
    end: {
      dateTime: end,
      timeZone: 'Europe/Paris'
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: reminderMinutes || 15 }
      ]
    },
    description: type ? `Type: ${type}` : undefined
  };

  const result = await calendar.events.insert({
    calendarId: 'primary',
    resource: event
  });

  return {
    id: result.data.id,
    summary: result.data.summary,
    start: result.data.start
  };
}
```

### Modification de src/llm/executor.js

Remplacer le mock Google Calendar :

```javascript
case 'create_event':
  const startDate = resolveDate(`${params.date} ${params.time || '10:00'}`);
  const duration = params.duration_minutes || 30;
  const endDate = dayjs(startDate).add(duration, 'minute').toISOString();

  if (params.domain === 'pro') {
    // Outlook â€” dÃ©jÃ  connectÃ© (sÃ©quence 07)
    const result = await createOutlookEvent({ ... });
    return { success: true, calendar: 'outlook', ...result };
  } else {
    // Google Calendar â€” maintenant connectÃ©
    const result = await createGoogleEvent({
      title: params.title,
      start: startDate,
      end: endDate,
      type: params.type,
      reminderMinutes: 15
    });
    return { success: true, calendar: 'google', ...result };
  }
```

## Test de validation

```bash
docker compose up -d --build

# Test perso
# Envoyer sur Telegram : "RDV dentiste mardi 14h"
# â†’ VÃ©rifier dans Google Calendar : Ã©vÃ©nement crÃ©Ã© mardi 14h

# Test pro (doit toujours aller dans Outlook)
# Envoyer : "RÃ©union Pomona jeudi 9h"
# â†’ VÃ©rifier dans Outlook : Ã©vÃ©nement crÃ©Ã©

# Les deux calendriers fonctionnent en parallÃ¨le
```

## Ce que la sÃ©quence suivante attend
- `create_event` + domain="pro" â†’ Outlook Calendar
- `create_event` + domain="perso" â†’ Google Calendar
- `google-auth.js` fournit un client authentifiÃ© (rÃ©utilisÃ© par sÃ©quence 10)
