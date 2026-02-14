# Séquence 08 — OUTLOOK MAIL (pro)

## Prérequis
- Séquence 07 terminée (auth MS Graph en place, token fonctionnel)
- Permission `Mail.ReadWrite` accordée dans Azure AD

## Mission
Connecter le tool `draft_email` (domain="pro") à Outlook. Le bot crée un brouillon dans Outlook — jamais d'envoi automatique.

## Fichier à créer

```
src/
└── connectors/
    └── msgraph-mail.js
```

## Fichier à modifier

```
src/llm/executor.js    # Router draft_email domain="pro" vers Outlook
```

## Specs détaillées

### src/connectors/msgraph-mail.js

```javascript
import { getAccessToken } from './msgraph-auth.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

export async function createOutlookDraft({ to, subject, body, importance }) {
  const token = await getAccessToken();

  const message = {
    subject: subject,
    body: {
      contentType: 'Text',
      content: body
    },
    toRecipients: [
      {
        emailAddress: { address: to }
      }
    ],
    importance: importance === 'urgent' ? 'high' : 'normal'
  };

  const response = await fetch(`${GRAPH_BASE}/me/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(message)
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Outlook Mail error: ${error.error?.message || response.status}`);
  }

  const result = await response.json();
  return { id: result.id, subject: result.subject };
}
```

**Important :** `POST /me/messages` crée un brouillon (pas d'envoi). Pour envoyer, il faudrait `POST /me/sendMail` — on ne l'utilise PAS.

### Modification de src/llm/executor.js

```javascript
case 'draft_email':
  if (params.domain === 'pro') {
    const result = await createOutlookDraft({
      to: params.to,
      subject: params.subject,
      body: params.body_instructions,
      importance: params.urgency
    });
    return { success: true, service: 'outlook', ...result };
  } else {
    // Gmail → sera connecté en séquence 10
    console.log('[MOCK] Gmail draft:', params);
    return { success: true, service: 'gmail_mock' };
  }
```

## Test de validation

```bash
docker compose up -d --build

# Test via Telegram
# Envoyer : "Mail à Pomona pour confirmer la livraison de jeudi"
# → Vérifier dans Outlook → Brouillons : mail présent
# → Le mail n'est PAS envoyé, juste en brouillon

# Test perso (doit être en mock)
# Envoyer : "Mail au dentiste pour décaler le rdv"
# → Logs : [MOCK] Gmail draft
```

## Ce que la séquence suivante attend
- `draft_email` + domain="pro" crée un brouillon dans Outlook
- `draft_email` + domain="perso" est en mock
- Aucun mail n'est jamais envoyé automatiquement
