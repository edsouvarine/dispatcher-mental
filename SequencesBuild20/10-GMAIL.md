# Séquence 10 — GMAIL (perso)

## Prérequis
- Séquence 09 terminée (auth Google en place)
- Scope Gmail ajouté aux credentials Google

## Mission
Connecter le tool `draft_email` (domain="perso") à Gmail. Le bot crée un brouillon — jamais d'envoi automatique.

## Étape préalable manuelle

Ajouter le scope Gmail au refresh token :
- Scope : `https://www.googleapis.com/auth/gmail.compose`
- Si le refresh token existant n'a pas ce scope, refaire le flow OAuth avec les deux scopes (Calendar + Gmail)

Activer "Gmail API" dans Google Cloud Console.

## Fichier à créer

```
src/
└── connectors/
    └── google-mail.js
```

## Fichier à modifier

```
src/llm/executor.js    # Remplacer le mock Gmail par le vrai appel
```

## Specs détaillées

### src/connectors/google-mail.js

```javascript
import { google } from 'googleapis';
import { oauth2Client } from './google-auth.js';

const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

export async function createGmailDraft({ to, subject, body }) {
  // Gmail API attend un message RFC 2822 encodé en base64
  const message = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    body
  ].join('\n');

  const encodedMessage = Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const result = await gmail.users.drafts.create({
    userId: 'me',
    resource: {
      message: {
        raw: encodedMessage
      }
    }
  });

  return {
    id: result.data.id,
    messageId: result.data.message.id
  };
}
```

### Modification de src/llm/executor.js

Remplacer le mock Gmail :

```javascript
case 'draft_email':
  if (params.domain === 'pro') {
    // Outlook — déjà connecté (séquence 08)
    const result = await createOutlookDraft({ ... });
    return { success: true, service: 'outlook', ...result };
  } else {
    // Gmail — maintenant connecté
    const result = await createGmailDraft({
      to: params.to,
      subject: params.subject,
      body: params.body_instructions
    });
    return { success: true, service: 'gmail', ...result };
  }
```

## Test de validation

```bash
docker compose up -d --build

# Test perso
# Envoyer sur Telegram : "Mail au dentiste pour décaler le rdv de mardi"
# → Vérifier dans Gmail → Brouillons : mail présent

# Test pro (doit toujours aller dans Outlook)
# Envoyer : "Mail à Pomona pour confirmer la commande"
# → Vérifier dans Outlook → Brouillons

# Aucun mail n'est envoyé automatiquement
```

## Ce que la séquence suivante attend
- `draft_email` + domain="pro" → brouillon Outlook
- `draft_email` + domain="perso" → brouillon Gmail
- **La Phase 2 est COMPLÈTE** — tous les connecteurs sont opérationnels
- Récapitulatif du routing complet :

```
create_task       → Airtable (pro et perso)
create_event      → Outlook Calendar (pro) / Google Calendar (perso)
draft_email       → Outlook Mail (pro) / Gmail (perso)
save_note         → Airtable (pro et perso)
link_to_project   → Airtable
set_reminder      → SQLite + Telegram
ask_clarification → Telegram
```
