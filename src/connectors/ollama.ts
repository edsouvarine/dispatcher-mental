/**
 * Client Ollama pour la génération d'embeddings sémantiques.
 * Modèle : nomic-embed-text (768 dimensions)
 * Utilisé pour la recherche de fragments similaires (find_related)
 */

const OLLAMA_BASE = process.env.OLLAMA_URL || 'http://dispatcher-ollama:11434';
const EMBED_MODEL = 'nomic-embed-text';

/**
 * Génère un vecteur d'embedding pour un texte donné.
 * Retourne null si Ollama n'est pas disponible (fail silencieux).
 */
export async function getEmbedding(text: string): Promise<number[] | null> {
  try {
    const response = await fetch(`${OLLAMA_BASE}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBED_MODEL, prompt: text.substring(0, 2000) }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    const data = await response.json() as { embedding?: number[] };
    return data.embedding || null;
  } catch {
    return null;
  }
}

/**
 * Vérifie si Ollama est disponible (timeout 2s).
 */
export async function isOllamaAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_BASE}/api/tags`, {
      signal: AbortSignal.timeout(2000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Similarité cosinus entre deux vecteurs.
 * Retourne une valeur entre -1 et 1 (1 = identique).
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
