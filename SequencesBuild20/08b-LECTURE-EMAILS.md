# Séquence 08b — LECTURE EMAILS (Outlook + Gmail)

## Prérequis
- Séquence 08 terminée (Outlook Mail : brouillons fonctionnels, token MS Graph valide)
- Séquence 10 terminée (Gmail : brouillons fonctionnels, auth Google en place)
- Boucle agentic opérationnelle (séquence 02b)
- Permission `Mail.Read` dans Azure AD (en plus de `Mail.ReadWrite` déjà en place)
- Scope `gmail.readonly` ajouté au refresh token Google (en plus de `gmail.compose`)

## Étape préalable manuelle

### Outlook
La permission `Mail.ReadWrite` (séquence 08) inclut déjà la lecture. Rien à faire.

### Gmail
Ajouter le scope de lecture au refresh token :
1. Refaire le flow OAuth avec les scopes combinés :
   - `https://www.googleapis.com/auth/gmail.compose` (déjà)
   - `https://www.googleapis.com/auth/gmail.readonly` (nouveau)
   - `https://www.googleapis.com/auth/calendar.events` (déjà)
2. Remplacer le `GOOGLE_REFRESH_TOKEN` dans `.env` avec le nouveau token

## Mission
Ajouter deux tools `read_emails` et `search_emails` pour que le bot puisse lire, trier et analyser les mails de Nico. Le routing pro/perso s'applique : Outlook pour le pro, Gmail pour le perso. Combiné avec la boucle agentic et la mémoire, le bot peut trier intelligemment et proposer des réponses contextualisées.

## Fichiers à modifier

```
src/llm/tools.js              # Ajouter read_emails et search_emails
src/llm/system-prompt.js      # Instructions de triage mail
src/llm/executor.js           # Router vers Outlook ou Gmail
src/connectors/msgraph-mail.js  # Ajouter lecture Outlook
src/connectors/google-mail.js   # Ajouter lecture Gmail
```

## Specs détaillées

### Ajout dans src/llm/tools.js

Ajouter ces 2 tools au tableau existant :

```javascript
{
  name: "read_emails",
  description: "Lire les mails récents ou non lus. Pro → Outlook, Perso → Gmail. Utiliser pour trier la boîte, vérifier ce qui attend une réponse, ou faire un point sur les mails.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        enum: ["pro", "perso"],
        description: "pro → Outlook, perso → Gmail"
      },
      filter: {
        type: "string",
        enum: ["unread", "recent", "flagged", "from_contact"],
        description: "unread = non lus, recent = dernières 24h, flagged = marqués importants, from_contact = d'un expéditeur précis"
      },
      from: {
        type: "string",
        description: "Filtrer par expéditeur (nécessaire si filter=from_contact)"
      },
      limit: {
        type: "integer",
        description: "Nombre max de mails à récupérer (défaut 10, max 20)"
      }
    },
    required: ["domain", "filter"]
  }
},
{
  name: "search_emails",
  description: "Chercher un mail spécifique par mots-clés dans le sujet, le contenu ou l'expéditeur. Utiliser quand le message fait référence à un mail précis ('le mail de Pomona', 'la facture de...').",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        enum: ["pro", "perso"],
        description: "pro → Outlook, perso → Gmail"
      },
      query: {
        type: "string",
        description: "Termes de recherche (sujet, contenu, expéditeur)"
      },
      limit: {
        type: "integer",
        description: "Nombre max de résultats (défaut 5)"
      }
    },
    required: ["domain", "query"]
  }
}
```

### Ajout dans src/llm/system-prompt.js

Ajouter au prompt système existant :

```
TRIAGE ET LECTURE MAIL :
- Si on te demande de trier/vérifier/lire les mails → utilise read_emails
- Classe les mails par urgence en te basant sur :
  → Ta connaissance des projets actifs et contacts (mémoire + contexte)
  → L'importance marquée dans le mail
  → Les deadlines connues liées aux projets
- Catégories de tri :
  🔴 URGENT : nécessite une réponse/action rapide
  🟡 À TRAITER : important mais pas urgent
  ⚪ INFORMATIF : newsletters, notifications, FYI
- Pour chaque mail urgent, propose UNE action concrète :
  → "Tu veux que je prépare une réponse ?" → draft_email
  → "Tu veux que je crée une tâche ?" → create_task
  → "Tu veux un rappel pour y répondre ?" → set_reminder
- Ne rédige JAMAIS de réponse sans validation explicite de Nico
- Si un mail concerne un projet connu, signale le lien avec 🔗
- Utilise la mémoire (résumés, fragments) pour contextualiser :
  Exemple : "Pomona : confirmation commande" + mémoire "commande passée mardi"
  → "🔗 C'est la confirmation de ta commande de mardi"
- Si on te demande de chercher un mail précis → utilise search_emails
  puis lis le contenu pour répondre à la question
```

### Ajout dans src/connectors/msgraph-mail.js

Ajouter les fonctions de lecture à côté de `createOutlookDraft` :

```javascript
/**
 * Lire les mails Outlook selon un filtre
 */
export async function getOutlookEmails({ filter, from, limit = 10 }) {
  const token = await getAccessToken();

  let url = `${GRAPH_BASE}/me/messages?$top=${Math.min(limit, 20)}&$orderby=receivedDateTime desc`;
  url += '&$select=id,subject,from,receivedDateTime,isRead,bodyPreview,importance,flag,hasAttachments';

  // Construire le filtre OData
  const filters = [];
  if (filter === 'unread') filters.push('isRead eq false');
  if (filter === 'flagged') filters.push("flag/flagStatus eq 'flagged'");
  if (filter === 'recent') {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    filters.push(`receivedDateTime ge ${yesterday}`);
  }
  if (from) filters.push(`from/emailAddress/address eq '${from}'`);

  if (filters.length > 0) {
    url += `&$filter=${filters.join(' and ')}`;
  }

  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Outlook read error: ${error.error?.message || response.status}`);
  }

  const data = await response.json();
  return data.value.map(m => ({
    id: m.id,
    subject: m.subject,
    from: m.from?.emailAddress?.address || 'inconnu',
    fromName: m.from?.emailAddress?.name || '',
    date: m.receivedDateTime,
    preview: m.bodyPreview?.substring(0, 200) || '',
    isRead: m.isRead,
    importance: m.importance,
    flagged: m.flag?.flagStatus === 'flagged',
    hasAttachments: m.hasAttachments
  }));
}

/**
 * Chercher des mails Outlook par mots-clés
 */
export async function searchOutlookEmails({ query, limit = 5 }) {
  const token = await getAccessToken();

  const url = `${GRAPH_BASE}/me/messages?$search="${encodeURIComponent(query)}"&$top=${limit}&$orderby=receivedDateTime desc&$select=id,subject,from,receivedDateTime,bodyPreview,importance`;

  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'ConsistencyLevel': 'eventual'
    }
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Outlook search error: ${error.error?.message || response.status}`);
  }

  const data = await response.json();
  return data.value.map(m => ({
    id: m.id,
    subject: m.subject,
    from: m.from?.emailAddress?.address || 'inconnu',
    fromName: m.from?.emailAddress?.name || '',
    date: m.receivedDateTime,
    preview: m.bodyPreview?.substring(0, 300) || '',
    importance: m.importance
  }));
}

/**
 * Lire le contenu complet d'un mail (pour répondre de manière informée)
 */
export async function getOutlookEmailContent(messageId) {
  const token = await getAccessToken();

  const response = await fetch(`${GRAPH_BASE}/me/messages/${messageId}?$select=subject,from,body,receivedDateTime`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!response.ok) throw new Error('Failed to read email content');

  const m = await response.json();
  // Extraire le texte brut du HTML si nécessaire
  let bodyText = m.body?.content || '';
  if (m.body?.contentType === 'html') {
    bodyText = bodyText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // Limiter à 1000 caractères pour ne pas exploser le contexte
  bodyText = bodyText.substring(0, 1000);

  return {
    id: m.id,
    subject: m.subject,
    from: m.from?.emailAddress?.address,
    date: m.receivedDateTime,
    body: bodyText
  };
}
```

### Ajout dans src/connectors/google-mail.js

Ajouter les fonctions de lecture à côté de `createGmailDraft` :

```javascript
/**
 * Lire les mails Gmail selon un filtre
 */
export async function getGmailEmails({ filter, from, limit = 10 }) {
  let query = '';
  if (filter === 'unread') query = 'is:unread';
  if (filter === 'recent') query = 'newer_than:1d';
  if (filter === 'flagged') query = 'is:starred';
  if (from) query += ` from:${from}`;

  const list = await gmail.users.messages.list({
    userId: 'me',
    q: query || undefined,
    maxResults: Math.min(limit, 20)
  });

  if (!list.data.messages || list.data.messages.length === 0) {
    return [];
  }

  const emails = [];
  for (const msg of list.data.messages) {
    const detail = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date']
    });

    const headers = detail.data.payload?.headers || [];
    const getHeader = (name) => headers.find(h => h.name === name)?.value || '';

    emails.push({
      id: detail.data.id,
      subject: getHeader('Subject'),
      from: getHeader('From'),
      fromName: getHeader('From').split('<')[0].trim(),
      date: getHeader('Date'),
      preview: detail.data.snippet?.substring(0, 200) || '',
      isRead: !detail.data.labelIds?.includes('UNREAD'),
      flagged: detail.data.labelIds?.includes('STARRED'),
      hasAttachments: (detail.data.payload?.parts || []).some(p => p.filename)
    });
  }

  return emails;
}

/**
 * Chercher des mails Gmail par mots-clés
 */
export async function searchGmailEmails({ query, limit = 5 }) {
  const list = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults: limit
  });

  if (!list.data.messages || list.data.messages.length === 0) {
    return [];
  }

  const emails = [];
  for (const msg of list.data.messages) {
    const detail = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date']
    });

    const headers = detail.data.payload?.headers || [];
    const getHeader = (name) => headers.find(h => h.name === name)?.value || '';

    emails.push({
      id: detail.data.id,
      subject: getHeader('Subject'),
      from: getHeader('From'),
      fromName: getHeader('From').split('<')[0].trim(),
      date: getHeader('Date'),
      preview: detail.data.snippet?.substring(0, 300) || ''
    });
  }

  return emails;
}

/**
 * Lire le contenu complet d'un mail Gmail
 */
export async function getGmailEmailContent(messageId) {
  const detail = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'full'
  });

  const headers = detail.data.payload?.headers || [];
  const getHeader = (name) => headers.find(h => h.name === name)?.value || '';

  // Extraire le body texte
  let bodyText = '';
  const parts = detail.data.payload?.parts || [detail.data.payload];
  for (const part of parts) {
    if (part.mimeType === 'text/plain' && part.body?.data) {
      bodyText = Buffer.from(part.body.data, 'base64').toString('utf-8');
      break;
    }
  }

  // Limiter à 1000 caractères
  bodyText = bodyText.substring(0, 1000);

  return {
    id: detail.data.id,
    subject: getHeader('Subject'),
    from: getHeader('From'),
    date: getHeader('Date'),
    body: bodyText
  };
}
```

### Modification de src/llm/executor.js

Ajouter les cases pour les nouveaux tools :

```javascript
import { getOutlookEmails, searchOutlookEmails } from '../connectors/msgraph-mail.js';
import { getGmailEmails, searchGmailEmails } from '../connectors/google-mail.js';

// Dans executeSingleTool() :

case 'read_emails':
  if (params.domain === 'pro') {
    const emails = await getOutlookEmails(params);
    return { success: true, service: 'outlook', count: emails.length, emails };
  } else {
    const emails = await getGmailEmails(params);
    return { success: true, service: 'gmail', count: emails.length, emails };
  }

case 'search_emails':
  if (params.domain === 'pro') {
    const results = await searchOutlookEmails(params);
    return { success: true, service: 'outlook', count: results.length, results };
  } else {
    const results = await searchGmailEmails(params);
    return { success: true, service: 'gmail', count: results.length, results };
  }
```

## Exemples de boucles agentic avec les mails

### Scénario 1 : Triage complet
```
Nico : "Trie mes mails pro"

Tour 1 → read_emails(domain=pro, filter=unread)
Résultat : 8 mails avec sujets, expéditeurs, aperçus

Tour 2 → LLM analyse avec le contexte (projets actifs, mémoire hebdo, fragments récents)
Réponse finale :

📬 *Tri Outlook — 8 non lus*

🔴 URGENT
• Mutualia : "Documents évaluation manquants" — deadline dans 3 jours
  🔗 Projet Mutualia
  💡 Tu veux que je prépare une réponse ?
• Pomona : "Rupture barquettes alu" — concerne ta commande de mardi
  💡 Tu veux que j'appelle ? Je crée un RDV ?

🟡 À TRAITER
• Transgourmet : nouvelle grille tarifaire
• Marie : planning congés été
• Mairie : renouvellement convention scolaire

⚪ INFORMATIF (3)
• Newsletter Restau'co, DGAL réglementation, Pomona promos
```

### Scénario 2 : Réponse contextualisée
```
Nico : "Réponds au mail de Mutualia"

Tour 1 → search_emails(domain=pro, query="Mutualia documents")
Résultat : mail trouvé avec contenu

Tour 2 → LLM lit le mail + mémoire (résumé semaine: "RDV Mutualia planifié, évaluation en cours")
        → draft_email via Sonnet (routing modèle)
Résultat : brouillon créé dans Outlook

Tour 3 → set_reminder("Vérifier réponse Mutualia", "demain 10h")
Résultat : rappel programmé

Réponse : ✅ Brouillon créé dans Outlook (vérifie avant d'envoyer)
          ⏰ Rappel demain 10h pour suivre
```

### Scénario 3 : Recherche perso
```
Nico : "Le dentiste m'a envoyé un mail avec les horaires, c'était quoi déjà ?"

Tour 1 → search_emails(domain=perso, query="dentiste horaires")
Résultat : mail trouvé

Tour 2 → LLM extrait l'info pertinente
Réponse : "Le cabinet du Dr Martin t'a envoyé ses nouveaux horaires le 12/06 :
           lundi-vendredi 8h-18h, fermé le mercredi après-midi."
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Lire les mails non lus (Outlook)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Montre-moi mes mails pro non lus","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Le LLM appelle read_emails(domain=pro, filter=unread)
# → Réponse avec classement par urgence

# Test 2 : Triage intelligent
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Trie mes mails pro, qu est-ce qui est urgent ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → Réponse structurée avec 🔴 🟡 ⚪

# Test 3 : Recherche spécifique
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Retrouve le dernier mail de Pomona","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → search_emails(domain=pro, query="Pomona")
# → Résumé du mail trouvé

# Test 4 : Boucle agentic — triage + action
# Sur Telegram : "Trie mes mails pro"
# → Réponse avec triage
# Puis : "Prépare une réponse pour Mutualia"
# → search_emails → draft_email (Sonnet) → set_reminder
# → Vérifier brouillon dans Outlook

# Test 5 : Mails perso (Gmail)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"J ai des mails perso non lus ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → read_emails(domain=perso, filter=unread)

# Test 6 : Sécurité — jamais d'envoi automatique
# Vérifier que le bot ne propose JAMAIS d'envoyer un mail directement
# Il crée toujours un BROUILLON que Nico doit valider manuellement
```

## Ce que la séquence suivante attend
- `read_emails` lit les mails Outlook (pro) et Gmail (perso) avec filtres
- `search_emails` cherche des mails par mots-clés dans les deux services
- Le LLM trie intelligemment grâce au contexte (projets, mémoire, fragments)
- La boucle agentic permet : lire → analyser → proposer action → exécuter si validé
- Aucun mail n'est jamais envoyé automatiquement (brouillons uniquement)
