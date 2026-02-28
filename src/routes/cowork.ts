/**
 * Route Cowork — Endpoint /webhook/cowork
 * Mode avancé avec auth Bearer + Claude Opus + tools étendus
 */

import { Router, Request, Response } from 'express';
import { runCoworkLoop } from '../llm/cowork-executor.js';
// Logger simple pour le mode cowork
const coworkLogger = {
  info: (msg: any) => console.log(JSON.stringify({ level: 'info', ...msg })),
  warn: (msg: any) => console.log(JSON.stringify({ level: 'warn', ...msg })),
  error: (msg: any) => console.error(JSON.stringify({ level: 'error', ...msg }))
};

export const coworkRouter = Router();

const COWORK_SECRET = process.env.COWORK_SECRET;

/**
 * POST /webhook/cowork
 * Headers: Authorization: Bearer <COWORK_SECRET> ou X-Cowork-Token: <COWORK_SECRET>
 * Body: { text: string, from?: string, session_id?: string, files?: string[] }
 */
coworkRouter.post('/', async (req: Request, res: Response) => {
  // Auth : Bearer token ou header X-Cowork-Token
  const authHeader = req.headers['authorization'] || req.headers['x-cowork-token'];
  const token = typeof authHeader === 'string'
    ? authHeader.replace(/^Bearer\s+/, '')
    : null;

  if (!COWORK_SECRET || token !== COWORK_SECRET) {
    coworkLogger.warn({ event: 'cowork_auth_failed', ip: req.ip });
    return res.status(401).json({ error: 'Non autorisé' });
  }

  const { text, from = 'user', session_id, files } = req.body;

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Champ text requis' });
  }

  try {
    coworkLogger.info({ event: 'cowork_request', from, length: text.length, session_id });

    const result = await runCoworkLoop({
      message: text,
      userId: from,
      sessionId: session_id,
      attachedFiles: files || []
    });

    res.json({
      success: true,
      data: {
        reply: result.reply,
        actions: result.actions,
        turns: result.turns,
        model: result.model,
        files_written: result.filesWritten || []
      }
    });
  } catch (err: any) {
    coworkLogger.error({ event: 'cowork_error', error: err.message });
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /webhook/cowork/health
 * Healthcheck spécifique cowork (vérifie que la route est montée)
 */
coworkRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    mode: 'cowork',
    configured: !!COWORK_SECRET,
    timestamp: new Date().toISOString()
  });
});
