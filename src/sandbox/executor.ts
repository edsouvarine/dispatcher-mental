import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import { CONFIG } from '../config/index.js';

const docker = new Docker();
const SANDBOX_DIR = path.join(CONFIG.dataDir, 'sandbox');

export interface SandboxResult {
  success: boolean;
  output?: string;
  error?: string;
  language: string;
}

export interface SandboxOptions {
  language: 'python' | 'javascript';
  code: string;
  timeout?: number;
}

export async function executeInSandbox({ language, code, timeout = 30 }: SandboxOptions): Promise<SandboxResult> {
  // Créer le dossier sandbox s'il n'existe pas
  await fs.mkdir(SANDBOX_DIR, { recursive: true });

  // Créer un dossier temporaire unique
  const runId = Date.now().toString(36);
  const runDir = path.join(SANDBOX_DIR, runId);
  await fs.mkdir(runDir, { recursive: true });

  // Limiter le timeout (max 120s)
  const effectiveTimeout = Math.min(timeout, 120);

  try {
    // Écrire le script
    const scriptFile = language === 'python' ? 'script.py' : 'script.js';
    await fs.writeFile(path.join(runDir, scriptFile), code);

    // Copier le Dockerfile approprié (playwright si le script l'utilise)
    const usesPlaywright = language === 'python' && /from playwright|import playwright/.test(code);
    const dockerfileName = usesPlaywright ? 'python-playwright' : (language === 'python' ? 'python' : 'nodejs');
    const dockerfileTemplate = path.join(
      process.cwd(),
      'src/sandbox/templates',
      `${dockerfileName}.Dockerfile`
    );
    if (usesPlaywright) {
      console.log('[Sandbox] Playwright détecté — utilisation de l\'image playwright');
    }
    await fs.copyFile(dockerfileTemplate, path.join(runDir, 'Dockerfile'));

    // Copier les helpers Python dans le build context
    if (language === 'python') {
      const helpersDir = path.join(process.cwd(), 'src/sandbox/templates');
      try {
        const files = await fs.readdir(helpersDir);
        for (const file of files.filter(f => f.endsWith('.py'))) {
          await fs.copyFile(path.join(helpersDir, file), path.join(runDir, file));
        }
      } catch {
        // Helpers non disponibles, on continue sans
      }
    }

    // Copier SQLite en read-only pour le sandbox
    const sqlitePath = path.join(CONFIG.dataDir, 'dispatcher.db');
    const sqliteCopyPath = path.join(runDir, 'dispatcher.db');
    await fs.copyFile(sqlitePath, sqliteCopyPath);
    await fs.chmod(sqliteCopyPath, 0o444); // Read-only

    // Build l'image Docker
    console.log(`[Sandbox] Building image for ${language}...`);
    const imageTag = `sandbox-${language}-${runId}`;
    
    const tarStream = await createTarStream(runDir);
    const stream = await docker.buildImage(tarStream, { 
      t: imageTag,
      dockerfile: 'Dockerfile',
      nocache: false
    });

    await new Promise<void>((resolve, reject) => {
      let buildOutput = '';
      docker.modem.followProgress(stream, (err: Error | null) => {
        if (err) {
          console.error('[Sandbox] Build error:', err.message);
          reject(err);
        } else {
          resolve();
        }
      }, (event: any) => {
        if (event.stream) {
          buildOutput += event.stream;
        }
        if (event.error) {
          console.error('[Sandbox] Build step error:', event.error);
        }
      });
    });

    // Créer et exécuter le container
    console.log(`[Sandbox] Running container with timeout ${effectiveTimeout}s...`);
    
    const container = await docker.createContainer({
      Image: imageTag,
      Env: [
        `AIRTABLE_API_KEY=${CONFIG.airtableApiKey}`,
        `AIRTABLE_BASE_ID=${CONFIG.airtableBaseId}`,
        `SQLITE_PATH=/sandbox/dispatcher.db`,
        `NOTION_API_KEY=${CONFIG.notionApiKey || ''}`,
        `NOTION_DB_INBOX=${CONFIG.notionDatabases.inbox || ''}`,
        `NOTION_DB_TODO=${CONFIG.notionDatabases.todo || ''}`,
        `NOTION_DB_IDEES=${CONFIG.notionDatabases.idees || ''}`,
        `NOTION_DB_LECTURES=${CONFIG.notionDatabases.lectures || ''}`,
        `NOTION_DB_OBJECTIFS=${CONFIG.notionDatabases.objectifs || ''}`,
        `NOTION_DB_COURSES=${CONFIG.notionDatabases.courses || ''}`,
        `NOTION_DB_SANTE=${CONFIG.notionDatabases.sante || ''}`,
      ],
      HostConfig: {
        Memory: 256 * 1024 * 1024, // 256 MB max
        MemorySwap: 256 * 1024 * 1024, // Pas de swap
        CpuQuota: 100000, // 1 CPU
        NetworkMode: 'bridge',
        AutoRemove: false // On gère le cleanup manuellement
      },
      AttachStdout: true,
      AttachStderr: true,
      Tty: false
    });

    await container.start();

    // Attendre le résultat avec timeout
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error(`Script timeout after ${effectiveTimeout}s`)), effectiveTimeout * 1000)
    );

    const resultPromise = container.wait();
    
    let containerResult;
    try {
      containerResult = await Promise.race([resultPromise, timeoutPromise]);
    } catch (timeoutError) {
      // Timeout atteint, tuer le container
      console.log('[Sandbox] Timeout reached, killing container...');
      await container.kill().catch(() => {});
      throw timeoutError;
    }

    // Récupérer les logs
    const logs = await container.logs({
      stdout: true,
      stderr: true,
      follow: false
    });

    const output = logs.toString('utf8').trim();
    const exitCode = containerResult.StatusCode;

    // Cleanup container
    await container.remove({ force: true }).catch(() => {});

    // Cleanup image
    try {
      const image = docker.getImage(imageTag);
      await image.remove({ force: true });
    } catch {
      // Ignorer les erreurs de cleanup d'image
    }

    // Cleanup dossier temporaire
    await fs.rm(runDir, { recursive: true, force: true });

    return {
      success: exitCode === 0,
      output: output,
      error: exitCode !== 0 ? `Script exited with code ${exitCode}` : undefined,
      language: language
    };

  } catch (error) {
    // Cleanup en cas d'erreur
    try {
      await fs.rm(runDir, { recursive: true, force: true });
    } catch {}

    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[Sandbox] Execution error:', errorMessage);

    return {
      success: false,
      error: errorMessage,
      language: language
    };
  }
}

// Créer un tar stream à partir d'un dossier
async function createTarStream(dirPath: string): Promise<NodeJS.ReadableStream> {
  // Utiliser une approche simple : créer un tar via child_process
  const { exec } = await import('child_process');
  const { promisify } = await import('util');
  const execAsync = promisify(exec);
  
  const tarPath = path.join(dirPath, '..', `sandbox-${Date.now()}.tar.gz`);
  
  await execAsync(`tar -czf "${tarPath}" -C "${dirPath}" .`);
  
  const stream = await fs.open(tarPath, 'r');
  const readStream = stream.createReadStream();
  
  // Nettoyer le fichier tar après utilisation
  readStream.on('close', () => {
    fs.unlink(tarPath).catch(() => {});
  });
  
  return readStream;
}

// Fonction alternative si Docker n'est pas disponible (mode fallback)
export async function executeInSandboxFallback({ language, code }: SandboxOptions): Promise<SandboxResult> {
  if (!code) {
    return { success: false, error: 'Aucun code fourni (appel outil tronqué ?)', language };
  }

  const { exec } = await import('child_process');
  const { promisify } = await import('util');
  const execAsync = promisify(exec);

  // Créer un fichier temporaire
  const tmpDir = path.join(CONFIG.dataDir, 'tmp');
  await fs.mkdir(tmpDir, { recursive: true });

  const scriptFile = language === 'python' ? 'script.py' : 'script.js';
  const scriptPath = path.join(tmpDir, `${Date.now()}-${scriptFile}`);

  await fs.writeFile(scriptPath, code);

  // Copier les helpers Python dans le répertoire d'exécution
  if (language === 'python') {
    const helpersDir = path.join(process.cwd(), 'src/sandbox/templates');
    try {
      const helpers = await fs.readdir(helpersDir);
      for (const file of helpers.filter(f => f.endsWith('.py'))) {
        await fs.copyFile(
          path.join(helpersDir, file),
          path.join(tmpDir, file)
        );
      }
    } catch {
      // Helpers non disponibles, on continue sans
    }
  }

  const scriptBasename = path.basename(scriptPath);
  const envVars = [
    `AIRTABLE_API_KEY="${CONFIG.airtableApiKey}"`,
    `AIRTABLE_BASE_ID="${CONFIG.airtableBaseId}"`,
    `NOTION_API_KEY="${CONFIG.notionApiKey || ''}"`,
  ].join(' ');

  const command = language === 'python'
    ? `cd "${tmpDir}" && ${envVars} python3 "${scriptBasename}"`
    : `cd "${tmpDir}" && ${envVars} node "${scriptBasename}"`;

  try {
    const { stdout, stderr } = await execAsync(command, { timeout: 30000 });
    await fs.unlink(scriptPath).catch(() => {});

    return {
      success: true,
      output: stdout || stderr,
      language: language
    };
  } catch (error: any) {
    await fs.unlink(scriptPath).catch(() => {});

    return {
      success: false,
      error: error.message,
      output: error.stdout || error.stderr,
      language: language
    };
  }
}
