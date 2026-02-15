# Séquence 21 — COWORK FILESYSTEM

## Prérequis
- Séquence 06 (Airtable) et 06c (améliorations) complètes
- Docker volume `dispatcher-data` accessible en écriture
- Séquence 23 (COWORK-GATEWAY) complète avant activation

## Mission
Permettre au dispatcher d'accéder au système de fichiers local dans un **sandbox sécurisé** :
lire, écrire, lister des fichiers dans des répertoires whitelistés, pour un usage "cowork" (travail en collaboration sur des documents).

## Répertoires autorisés (whitelist)

```
/app/data/workspace/          # Documents de travail (dans le container)
/app/data/exports/            # Exports générés par le dispatcher
/app/data/uploads/            # Fichiers envoyés par l'utilisateur
```

Ces répertoires sont montés via `docker-compose.yml` vers :
```
~/projets/workflow2.0/data/workspace/
~/projets/workflow2.0/data/exports/
~/projets/workflow2.0/data/uploads/
```

## Fichiers à créer/modifier

```
src/connectors/filesystem.ts   # Nouveau : accès fichiers sandboxé
src/llm/tools.ts               # Nouveaux tools : read_file, write_file, list_files
src/llm/executor.ts            # Câblage des nouveaux tools
src/llm/system-prompt.ts       # Instructions cowork filesystem
docker-compose.yml             # Ajout volumes workspace/exports/uploads
```

## Specs — src/connectors/filesystem.ts

```typescript
import * as fs from 'fs/promises';
import * as path from 'path';

const ALLOWED_ROOTS = [
  '/app/data/workspace',
  '/app/data/exports',
  '/app/data/uploads'
];

const MAX_FILE_SIZE = 500 * 1024; // 500 Ko max en lecture

/**
 * Valide qu'un chemin est dans la whitelist (protection path traversal)
 */
function validatePath(filePath: string): string {
  const resolved = path.resolve(filePath);
  const allowed = ALLOWED_ROOTS.some(root => resolved.startsWith(root + '/') || resolved === root);
  if (!allowed) {
    throw new Error(`Accès refusé : ${filePath} n'est pas dans un répertoire autorisé`);
  }
  return resolved;
}

/**
 * Liste les fichiers d'un répertoire autorisé
 */
export async function listFiles(dirPath: string): Promise<Array<{
  name: string;
  type: 'file' | 'dir';
  size?: number;
  modified?: string;
}>> {
  const safe = validatePath(dirPath);
  const entries = await fs.readdir(safe, { withFileTypes: true });
  const result = [];
  for (const e of entries) {
    const info: any = { name: e.name, type: e.isDirectory() ? 'dir' : 'file' };
    if (e.isFile()) {
      const stat = await fs.stat(path.join(safe, e.name));
      info.size = stat.size;
      info.modified = stat.mtime.toISOString();
    }
    result.push(info);
  }
  return result;
}

/**
 * Lit le contenu d'un fichier (texte uniquement, taille limitée)
 */
export async function readFile(filePath: string): Promise<{
  content: string;
  size: number;
  truncated: boolean;
}> {
  const safe = validatePath(filePath);
  const stat = await fs.stat(safe);

  if (stat.size > MAX_FILE_SIZE) {
    // Lecture partielle avec avertissement
    const fd = await fs.open(safe, 'r');
    const buffer = Buffer.alloc(MAX_FILE_SIZE);
    await fd.read(buffer, 0, MAX_FILE_SIZE, 0);
    await fd.close();
    return {
      content: buffer.toString('utf8'),
      size: stat.size,
      truncated: true
    };
  }

  const content = await fs.readFile(safe, 'utf8');
  return { content, size: stat.size, truncated: false };
}

/**
 * Écrit du contenu dans un fichier (workspace ou exports uniquement)
 */
export async function writeFile(
  filePath: string,
  content: string,
  mode: 'overwrite' | 'append' = 'overwrite'
): Promise<{ success: true; path: string; size: number }> {
  const safe = validatePath(filePath);

  // Écriture uniquement dans workspace et exports (pas uploads = readonly)
  const isWritable = ['/app/data/workspace', '/app/data/exports'].some(
    root => safe.startsWith(root + '/') || safe === root
  );
  if (!isWritable) {
    throw new Error(`Écriture refusée dans ${filePath} (répertoire en lecture seule)`);
  }

  // Créer le répertoire parent si besoin
  await fs.mkdir(path.dirname(safe), { recursive: true });

  if (mode === 'append') {
    await fs.appendFile(safe, content, 'utf8');
  } else {
    await fs.writeFile(safe, content, 'utf8');
  }

  const stat = await fs.stat(safe);
  return { success: true, path: safe, size: stat.size };
}
```

## Nouveaux tools dans src/llm/tools.ts

```typescript
{
  name: "list_files",
  description: "Lister les fichiers dans un répertoire de travail autorisé (workspace, exports, uploads)",
  input_schema: {
    type: "object",
    properties: {
      path: {
        type: "string",
        description: "Chemin du répertoire. Ex: /app/data/workspace ou /app/data/workspace/projets"
      }
    },
    required: ["path"]
  }
},
{
  name: "read_file",
  description: "Lire le contenu d'un fichier texte dans la zone de travail. Max 500Ko. Pour les fichiers trop grands, le contenu sera tronqué.",
  input_schema: {
    type: "object",
    properties: {
      path: { type: "string", description: "Chemin complet du fichier à lire" }
    },
    required: ["path"]
  }
},
{
  name: "write_file",
  description: "Écrire ou modifier un fichier dans workspace ou exports. Utiliser pour créer des rapports, résumés, exports.",
  input_schema: {
    type: "object",
    properties: {
      path:    { type: "string", description: "Chemin du fichier (dans /app/data/workspace/ ou /app/data/exports/)" },
      content: { type: "string", description: "Contenu à écrire" },
      mode:    { type: "string", enum: ["overwrite", "append"], description: "overwrite = remplace tout, append = ajoute à la fin" }
    },
    required: ["path", "content"]
  }
}
```

## Ajout dans docker-compose.yml

```yaml
services:
  dispatcher-mental:
    volumes:
      - ./data:/app/data          # Déjà existant
      - ./data/workspace:/app/data/workspace
      - ./data/exports:/app/data/exports
      - ./data/uploads:/app/data/uploads
```

> **Note** : Ces volumes sont des sous-dossiers de `./data` déjà monté. Seul l'ajout des sous-répertoires explicites dans `.gitignore` est nécessaire.

## Ajout dans .gitignore

```
data/workspace/*
data/exports/*
data/uploads/*
!data/workspace/.gitkeep
!data/exports/.gitkeep
!data/uploads/.gitkeep
```

## Ajout dans src/llm/system-prompt.ts

```
COWORK — SYSTÈME DE FICHIERS :
- Zone de travail : /app/data/workspace/ (lecture + écriture)
- Exports : /app/data/exports/ (écriture uniquement)
- Uploads : /app/data/uploads/ (lecture uniquement = fichiers envoyés par l'utilisateur)
- JAMAIS accéder à des chemins hors whitelist
- Pour les analyses longues : lire le fichier → analyser → écrire le rapport dans exports/
- Nommer les exports clairement : rapport_YYYY-MM-DD_sujet.txt
```

## Test de validation

```bash
# Prérequis : créer les répertoires
mkdir -p ~/projets/workflow2.0/data/workspace
mkdir -p ~/projets/workflow2.0/data/exports
mkdir -p ~/projets/workflow2.0/data/uploads

# Test 1 : Créer un fichier
# Message cowork : "Crée un fichier notes.txt dans workspace avec 'Réunion du 15/02'"
# → write_file(/app/data/workspace/notes.txt, ...)
# → Vérifier : cat ~/projets/workflow2.0/data/workspace/notes.txt

# Test 2 : Lire un fichier
# Message cowork : "Lis le fichier workspace/notes.txt"
# → read_file → contenu retourné dans la réponse

# Test 3 : Path traversal bloqué
# → writeFile('/app/data/workspace/../../etc/passwd', ...) doit lever une erreur

# Test 4 : Fichier trop grand
# → Créer un fichier > 500Ko → read_file doit retourner truncated:true
```

## Ce que la séquence suivante attend
- `listFiles()`, `readFile()`, `writeFile()` exportés depuis filesystem.ts
- Tools `list_files`, `read_file`, `write_file` disponibles en mode cowork
- Sandbox opérationnel (path traversal bloqué)
- Répertoires créés et montés dans Docker
