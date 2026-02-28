/**
 * Connecteur Filesystem — Mode Cowork
 * Accès sandboxé aux fichiers dans des répertoires whitelistés
 */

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
  const allowed = ALLOWED_ROOTS.some(root => 
    resolved.startsWith(root + '/') || resolved === root
  );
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
  
  try {
    const entries = await fs.readdir(safe, { withFileTypes: true });
    const result = [];
    
    for (const e of entries) {
      // Ignorer les fichiers cachés et .gitkeep
      if (e.name.startsWith('.')) continue;
      
      const info: any = { 
        name: e.name, 
        type: e.isDirectory() ? 'dir' : 'file' 
      };
      
      if (e.isFile()) {
        try {
          const stat = await fs.stat(path.join(safe, e.name));
          info.size = stat.size;
          info.modified = stat.mtime.toISOString();
        } catch {
          // Ignorer les erreurs de stat
        }
      }
      result.push(info);
    }
    
    return result;
  } catch (err: any) {
    if (err.code === 'ENOENT') {
      throw new Error(`Répertoire non trouvé : ${dirPath}`);
    }
    throw err;
  }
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
  
  try {
    const stat = await fs.stat(safe);
    
    if (!stat.isFile()) {
      throw new Error(`${filePath} n'est pas un fichier`);
    }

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
  } catch (err: any) {
    if (err.code === 'ENOENT') {
      throw new Error(`Fichier non trouvé : ${filePath}`);
    }
    throw err;
  }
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

/**
 * Vérifie si un fichier existe (utilitaire interne)
 */
export async function fileExists(filePath: string): Promise<boolean> {
  try {
    const safe = validatePath(filePath);
    const stat = await fs.stat(safe);
    return stat.isFile();
  } catch {
    return false;
  }
}

/**
 * Supprime un fichier (uniquement dans workspace, avec confirmation)
 * Utilisé avec précaution — préférer l'archivage
 */
export async function deleteFile(filePath: string): Promise<{ success: true; deleted: string }> {
  const safe = validatePath(filePath);
  
  // Suppression uniquement dans workspace
  const isDeletable = safe.startsWith('/app/data/workspace/');
  
  if (!isDeletable) {
    throw new Error(`Suppression refusée : ${filePath} n'est pas dans workspace/`);
  }

  await fs.unlink(safe);
  return { success: true, deleted: safe };
}
