# Séquence 12 — ROUTING MODÈLE (Haiku / Sonnet)

## Prérequis
- Séquences 08 et 10 terminées (les deux connecteurs mail opérationnels)
- Séquence 11 terminée (Puzzle Assembler)

## Mission
Utiliser Haiku par défaut pour le dispatch (rapide, pas cher). Quand le bot doit rédiger un vrai mail, basculer automatiquement sur Sonnet pour une meilleure qualité de rédaction.

## Fichier à modifier

```
src/llm/client.js       # Accepter un paramètre model
src/llm/executor.js     # Détecter quand upgrader vers Sonnet
```

## Specs détaillées

### Modification de src/llm/client.js

Rendre le modèle paramétrable :

```javascript
export async function callLLM(userMessage, options = {}) {
  const model = options.model || config.dispatcherModel; // défaut : haiku

  const response = await client.messages.create({
    model: model,
    max_tokens: options.maxTokens || 1024,
    system: options.systemPrompt || systemPrompt,
    tools: options.tools || tools,
    messages: [{ role: 'user', content: userMessage }]
  });
  return response;
}
```

### Modification de src/llm/executor.js

Après le premier appel LLM (Haiku), si le tool `draft_email` est appelé :
1. Récupérer les `body_instructions` du tool call
2. Faire un 2e appel LLM avec Sonnet pour rédiger le mail complet
3. Utiliser le résultat comme body du brouillon

```javascript
case 'draft_email':
  let emailBody = params.body_instructions;

  // Si les instructions sont courtes et le mail mérite une rédaction
  // → appeler Sonnet pour rédiger un vrai mail
  if (params.body_instructions && params.body_instructions.length > 10) {
    try {
      const redactionResponse = await callLLM(
        `Rédige un mail professionnel court et cordial en français.
         Destinataire : ${params.to}
         Objet : ${params.subject}
         Instructions : ${params.body_instructions}
         Contexte : Nico gère une cuisine collective.
         Retourne UNIQUEMENT le texte du mail, sans objet ni signature.`,
        {
          model: 'claude-sonnet-4-5-20250514',  // ou le modèle Sonnet configuré
          maxTokens: 512,
          tools: [],  // pas de tools pour la rédaction
          systemPrompt: 'Tu es un assistant de rédaction. Réponds uniquement avec le texte demandé.'
        }
      );
      // Extraire le texte de la réponse
      const textBlock = redactionResponse.content.find(b => b.type === 'text');
      if (textBlock) {
        emailBody = textBlock.text;
      }
    } catch (err) {
      console.warn('[ROUTING] Sonnet call failed, using raw instructions:', err.message);
      // Fallback : utiliser les instructions brutes
    }
  }

  // Envoyer le brouillon avec le body rédigé
  if (params.domain === 'pro') {
    return await createOutlookDraft({ ...params, body: emailBody });
  } else {
    return await createGmailDraft({ ...params, body: emailBody });
  }
```

### Variables d'environnement

Ajouter dans `.env` :

```env
DISPATCHER_MODEL=claude-haiku-4-5-20251001       # dispatch (rapide)
REDACTION_MODEL=claude-sonnet-4-5-20250514       # rédaction mail (qualité)
```

Et dans config.js :
```javascript
redactionModel: process.env.REDACTION_MODEL || 'claude-sonnet-4-5-20250514',
```

## Estimation coûts

- Dispatch (Haiku) : ~30 appels/jour × ~700 tokens = ~$0.003/jour
- Rédaction (Sonnet) : ~2 appels/jour × ~700 tokens = ~$0.02/jour
- **Total : ~$0.70/mois**

## Test de validation

```bash
docker compose up -d --build

# Test dispatch normal (Haiku)
# Envoyer : "Acheter du sel"
# → Rapide, tâche créée → Haiku utilisé (vérifier dans les logs)

# Test mail (Sonnet activé)
# Envoyer : "Mail à Pomona pour demander un avoir sur la dernière facture"
# → Vérifier dans Outlook Brouillons :
#   le body doit être un vrai mail rédigé (pas juste "demander un avoir")
# → Logs : appel Sonnet visible

# Test fallback
# Si Sonnet est indisponible → le body doit être les instructions brutes
```

## Ce que la séquence suivante attend
- Haiku est utilisé par défaut pour le dispatch
- Sonnet est appelé automatiquement pour la rédaction de mails
- Le routing est transparent pour l'utilisateur
- Le fallback fonctionne si Sonnet est indisponible
