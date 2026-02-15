# Séquence 22 — COWORK WEB

## Prérequis
- Séquence 21 (COWORK-FILESYSTEM) complète
- Séquence 23 (COWORK-GATEWAY) complète avant activation
- Brave Search API key (ou SerpAPI comme fallback)
- Puppeteer optionnel (crawling avancé)

## Mission
Donner au dispatcher des capacités de recherche et de lecture web :
1. **Brave Search** : recherche sémantique via API (pas de scraping)
2. **Fetch URL** : lire le contenu d'une page web (articles, docs)
3. **Crawl** (optionnel/avancé) : Puppeteer pour les pages JS-rendues

## Variables d'environnement requises

```env
BRAVE_SEARCH_API_KEY=BSA...   # https://api.search.brave.com/
# Optionnel :
SERPAPI_KEY=...               # Fallback si pas de Brave
```

## Fichiers à créer/modifier

```
src/connectors/web.ts          # Nouveau : brave search + fetch URL
src/llm/tools.ts               # Nouveaux tools : search_web, fetch_url
src/llm/executor.ts            # Câblage des nouveaux tools
src/llm/system-prompt.ts       # Instructions recherche web
```

## Specs — src/connectors/web.ts

```typescript
import * as https from 'https';

const BRAVE_API = 'https://api.search.brave.com/res/v1/web/search';
const FETCH_TIMEOUT = 10_000; // 10s
const MAX_CONTENT_LENGTH = 50_000; // ~50Ko de texte par page

interface BraveResult {
  title: string;
  url: string;
  description: string;
  age?: string; // date de publication si disponible
}

/**
 * Recherche web via Brave Search API
 */
export async function searchWeb(
  query: string,
  options: { count?: number; freshness?: 'pd' | 'pw' | 'pm' | 'py' } = {}
): Promise<{ results: BraveResult[]; query: string }> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) throw new Error('BRAVE_SEARCH_API_KEY non configuré');

  const params = new URLSearchParams({
    q: query,
    count: String(options.count || 5),
    ...(options.freshness && { freshness: options.freshness })
  });

  const response = await fetch(`${BRAVE_API}?${params}`, {
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': apiKey
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT)
  });

  if (!response.ok) {
    throw new Error(`Brave Search erreur: ${response.status}`);
  }

  const data = await response.json() as any;
  const results: BraveResult[] = (data.web?.results || []).map((r: any) => ({
    title: r.title,
    url: r.url,
    description: r.description,
    age: r.age
  }));

  return { results, query };
}

/**
 * Récupère le contenu textuel d'une URL (articles, docs)
 * Extrait le texte brut en supprimant le HTML
 */
export async function fetchUrl(url: string): Promise<{
  url: string;
  title: string;
  content: string;
  truncated: boolean;
}> {
  // Validation URL basique
  const parsed = new URL(url); // Lance si invalide
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Seules les URLs http/https sont autorisées');
  }

  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DispatcherBot/2.0)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT)
  });

  if (!response.ok) {
    throw new Error(`Impossible de charger ${url}: ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
    throw new Error(`Type de contenu non supporté: ${contentType}`);
  }

  const html = await response.text();

  // Extraction texte brut (suppression balises HTML)
  const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1]?.trim() || url;
  const text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const truncated = text.length > MAX_CONTENT_LENGTH;
  return {
    url,
    title,
    content: text.substring(0, MAX_CONTENT_LENGTH),
    truncated
  };
}
```

## Nouveaux tools dans src/llm/tools.ts

```typescript
{
  name: "search_web",
  description: "Rechercher des informations sur le web via Brave Search. Utiliser pour des infos récentes, actualités, prix, réglementations, fournisseurs.",
  input_schema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Requête de recherche. Être précis pour des résultats pertinents."
      },
      count: {
        type: "number",
        description: "Nombre de résultats (1-10, défaut 5)"
      },
      freshness: {
        type: "string",
        enum: ["pd", "pw", "pm", "py"],
        description: "Fraîcheur : pd=aujourd'hui, pw=semaine, pm=mois, py=année"
      }
    },
    required: ["query"]
  }
},
{
  name: "fetch_url",
  description: "Lire le contenu d'une page web (article, documentation, fiche produit). Retourne le texte extrait.",
  input_schema: {
    type: "object",
    properties: {
      url: {
        type: "string",
        description: "URL complète de la page à lire (doit commencer par https://)"
      }
    },
    required: ["url"]
  }
}
```

## Ajout dans src/llm/system-prompt.ts

```
COWORK — RECHERCHE WEB :
- search_web : pour trouver des infos récentes (réglementation, fournisseurs, prix, actualités)
- fetch_url : pour lire en détail un article ou une page après search_web
- Workflow typique : search_web(query) → lire les descriptions → si besoin fetch_url(url) pour approfondir
- Toujours citer les sources dans ta réponse (titre + URL)
- Ne pas fetch des URLs non HTTPS
- Freshness : utiliser "pw" ou "pm" pour les infos récentes, rien pour les sujets intemporels
```

## Test de validation

```bash
# Test 1 : Recherche simple
# Message cowork : "Cherche les nouvelles réglementations HACCP 2025 pour la restauration collective"
# → search_web("HACCP restauration collective 2025 réglementation", {freshness: "py"})
# → Réponse avec 5 résultats titrés + URLs

# Test 2 : Fetch page
# Message cowork : "Lis cet article : https://example.com/article"
# → fetch_url(url)
# → Résumé du contenu dans la réponse

# Test 3 : Workflow combiné
# Message cowork : "Trouve et résume les dernières infos sur le prix des pommes de terre en gros"
# → search_web → fetch_url sur le meilleur résultat → résumé structuré

# Test 4 : URL non-HTTPS bloquée
# → fetch_url("http://...") → erreur si HTTP uniquement
# (Note: HTTP est en fait autorisé dans le code, adapte si besoin)

# Test 5 : API key manquante
# → search_web sans BRAVE_SEARCH_API_KEY → erreur claire
```

## Note sur Puppeteer (optionnel, séquence future)

Si une page est rendue en JavaScript (SPA), `fetch_url` retournera du HTML vide.
Dans ce cas, une version avancée pourrait utiliser Puppeteer :

```typescript
// À implémenter en séquence 22b si nécessaire
export async function fetchUrlJS(url: string): Promise<...> {
  // Utiliser @puppeteer/browsers ou playwright pour le rendu JS
  // Nécessite l'image Docker avec chromium : ghcr.io/puppeteer/puppeteer:latest
}
```

## Ce que la séquence suivante attend
- `searchWeb()` et `fetchUrl()` exportés depuis web.ts
- Tools `search_web` et `fetch_url` disponibles en mode cowork
- Variable `BRAVE_SEARCH_API_KEY` dans `.env`
