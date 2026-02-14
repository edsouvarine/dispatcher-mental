# Séquence 19 — RECHERCHE WEB

## Prérequis
- Phase 1 complète
- Boucle agentic opérationnelle (séquence 02b)
- Séquence 06b terminée (Notion pour sauvegarder les résultats)
- Clé API Brave Search (gratuit jusqu'à 2000 requêtes/mois)

## Étape préalable manuelle

1. Aller sur https://brave.com/search/api/
2. Créer un compte → plan "Free" (2000 requêtes/mois, largement suffisant)
3. Copier la clé API → `BRAVE_SEARCH_API_KEY`
4. Ajouter dans `.env` :
   ```env
   BRAVE_SEARCH_API_KEY=BSA...
   ```
5. Ajouter dans `src/config.js` :
   ```javascript
   braveSearchApiKey: process.env.BRAVE_SEARCH_API_KEY,
   ```

## Mission
Ajouter un tool `web_search` pour que le bot puisse chercher des informations sur le web. Combiné avec la boucle agentic, le bot peut chercher → résumer → sauvegarder dans Notion ou créer une tâche. Indispensable pour les questions réglementaires, les fournisseurs, et les recherches pratiques.

## Fichiers à modifier

```
src/llm/tools.js          # Ajouter web_search
src/llm/system-prompt.js   # Instructions de recherche
src/llm/executor.js        # Connecter au service de recherche
```

## Fichier à créer

```
src/connectors/brave-search.js   # Client API Brave Search
```

## Specs détaillées

### Ajout dans src/llm/tools.js

```javascript
{
  name: "web_search",
  description: "Chercher des informations sur le web. Utiliser pour : questions réglementaires (HACCP, normes), recherche de fournisseurs, informations pratiques, vérification de faits, actualités du secteur restauration collective.",
  input_schema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Requête de recherche. Être précis et inclure le contexte (ex: 'norme température transport repas collectif 2025' plutôt que 'norme température')"
      },
      limit: {
        type: "integer",
        description: "Nombre de résultats (défaut 5, max 10)"
      }
    },
    required: ["query"]
  }
}
```

### Ajout dans src/llm/system-prompt.js

```
RECHERCHE WEB :
- Utilise web_search quand :
  → La question porte sur une réglementation ou norme (HACCP, hygiène, transport)
  → On te demande de trouver un fournisseur ou un produit
  → L'info n'est pas dans ta mémoire ou ton contexte
  → On te demande un prix, une adresse, un horaire actuel
- Après une recherche :
  → Résume les résultats de manière concise
  → Cite les sources pertinentes
  → Propose de sauvegarder l'info si elle est réutilisable :
    "💡 Tu veux que je sauvegarde cette info ?" → add_to_notion ou save_note
  → Propose de créer une tâche si c'est actionnable :
    "💡 Tu veux que je crée une tâche pour contacter ce fournisseur ?"
- Ne cherche PAS si tu connais déjà la réponse avec confiance
- Formule des requêtes précises et en français quand le sujet est franco-français
```

### src/connectors/brave-search.js

```javascript
import { config } from '../config.js';

const BRAVE_API_URL = 'https://api.search.brave.com/res/v1/web/search';

/**
 * Recherche web via Brave Search API
 * @param {string} query - Requête de recherche
 * @param {number} limit - Nombre de résultats (défaut 5)
 * @returns {Array} Résultats formatés
 */
export async function searchWeb({ query, limit = 5 }) {
  if (!config.braveSearchApiKey) {
    throw new Error('BRAVE_SEARCH_API_KEY non configurée');
  }

  const params = new URLSearchParams({
    q: query,
    count: Math.min(limit, 10).toString(),
    search_lang: 'fr',
    country: 'FR',
    text_decorations: 'false'
  });

  const response = await fetch(`${BRAVE_API_URL}?${params}`, {
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': config.braveSearchApiKey
    }
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Brave Search error ${response.status}: ${errorText}`);
  }

  const data = await response.json();

  // Formater les résultats web
  const results = (data.web?.results || []).map(r => ({
    title: r.title,
    url: r.url,
    description: r.description?.substring(0, 300) || '',
    age: r.age || null  // "2 hours ago", "3 days ago", etc.
  }));

  // Ajouter les résultats "FAQ" si disponibles
  const faq = (data.faq?.results || []).map(r => ({
    question: r.question,
    answer: r.answer?.substring(0, 200) || '',
    source: r.url
  }));

  return {
    results,
    faq: faq.length > 0 ? faq : undefined,
    query,
    totalEstimated: data.web?.totalEstimatedMatches || 0
  };
}
```

### Modification de src/llm/executor.js

```javascript
import { searchWeb } from '../connectors/brave-search.js';

// Dans executeSingleTool() :

case 'web_search':
  try {
    const searchResults = await searchWeb(params);
    return {
      success: true,
      count: searchResults.results.length,
      results: searchResults.results,
      faq: searchResults.faq
    };
  } catch (err) {
    console.error('[WEB_SEARCH] Error:', err.message);
    return { success: false, error: `Recherche échouée: ${err.message}` };
  }
```

## Exemples de boucles agentic

### Recherche réglementaire → sauvegarde
```
Nico : "C'est quoi la norme température pour le transport des repas ?"

Tour 1 → web_search(query="norme température transport repas collectif réglementation France")
Résultat : 5 liens avec descriptions

Tour 2 → LLM résume les résultats :
"Les repas en liaison chaude doivent être maintenus à +63°C minimum.
En liaison froide, entre 0°C et +3°C. Le temps de transport ne doit pas
excéder 1h en liaison chaude.

Sources : DGAL, service-public.fr

💡 Tu veux que je sauvegarde cette info dans tes notes pro ?"

Tour 3 (si oui) → save_note(domain=pro, content="Normes transport repas : +63°C liaison chaude, 0-3°C liaison froide, max 1h transport", category=reference, linked_project="Portage repas")
```

### Recherche fournisseur → tâche
```
Nico : "Trouve-moi un fournisseur de barquettes compostables"

Tour 1 → web_search(query="fournisseur barquettes compostables restauration collective France")
Résultat : plusieurs fournisseurs

Tour 2 → LLM résume et compare :
"J'ai trouvé 3 fournisseurs potentiels :
1. Ecolomique — barquettes bagasse, à partir de 0.15€/u
2. Greenkit — gamme complète restauration, livraison France
3. Covr — spécialisé collectivités, certification OK Compost

💡 Tu veux que je crée une tâche pour les contacter ?"

Tour 3 (si oui) → create_task(title="Contacter fournisseurs barquettes compostables (Ecolomique, Greenkit, Covr)", domain=pro, priority=moyenne)
```

### Recherche perso → Notion
```
Nico : "C'est quoi le batch cooking, comment s'y mettre ?"

Tour 1 → web_search(query="batch cooking débutant guide méthode")
Résultat : articles et guides

Tour 2 → LLM résume :
"Le batch cooking c'est préparer en 2-3h le dimanche les repas de la semaine.
Étapes : planifier le menu → faire la liste → cuisiner par lots → stocker.

Sources : Cuisine AZ, Marmiton

💡 Tu veux que je sauvegarde dans tes idées Notion ?"

Tour 3 (si oui) → add_to_notion(database=idees, title="Batch cooking — méthode", content="...", tags=["cuisine", "organisation"])
```

## Limites et coûts

- **Brave Free** : 2000 requêtes/mois (largement suffisant pour ~5-10 recherches/jour)
- **Brave Starter** : 10 000 req/mois pour $5/mois si besoin de plus
- Pas d'accès au contenu complet des pages (juste les snippets). Si besoin de lire une page complète, il faudrait ajouter un `web_fetch` — mais les snippets suffisent dans 90% des cas.
- Les résultats sont publics — pas d'accès aux contenus paywall.

## Ajout dans .env.example

```env
# Web Search
BRAVE_SEARCH_API_KEY=
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Recherche simple
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"C est quoi la température réglementaire pour le transport des repas ?","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → web_search → résumé structuré avec sources

# Test 2 : Recherche fournisseur
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Trouve-moi des alternatives à Pomona pour les fruits et légumes","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → web_search → liste de fournisseurs → proposition de tâche

# Test 3 : Boucle agentic (recherche → sauvegarde)
# Sur Telegram : "C'est quoi les nouvelles règles HACCP ?"
# → Résumé avec sources
# Puis : "Oui sauvegarde ça"
# → save_note ou add_to_notion

# Test 4 : Le LLM ne cherche PAS quand il sait
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Commander des barquettes alu chez Transgourmet","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → create_task directement, PAS de web_search
```

## Ce que la séquence suivante attend
- `web_search` interroge Brave Search et retourne des résultats formatés
- Le LLM résume intelligemment et propose des actions de suivi
- La boucle agentic permet : chercher → résumer → sauvegarder/créer tâche
- Le connecteur gère les erreurs et les quotas sans crasher
