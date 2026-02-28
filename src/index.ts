import express from 'express';
import { CONFIG } from './config/index.js';
import { logger } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import webhookRoutes from './routes/webhook.js';
import whatsappRoutes from './routes/whatsapp.js';
import { coworkRouter } from './routes/cowork.js';
import { twaRouter } from './routes/twa.js';
import { initDatabase } from './db/init.js';
import { startReminderChecker } from './cron/reminder-checker.js';
import { startDailySynthesis } from './cron/daily-synthesis.js';
import { startMemoryCompressor } from './cron/memory-compressor.js';
import { startHeartbeat } from './cron/heartbeat.js';
import { startMorningBriefing, generateAndSendBriefing } from './cron/morning-briefing.js';
import { getUsageStats } from './monitoring/llm-usage-tracker.js';

const app = express();

// Middleware
app.use(express.json());
app.use(logger);

// Routes
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// Test webhook
app.get('/webhook/test', (_req, res) => {
  res.json({
    success: true,
    message: 'Webhook opérationnel',
    timestamp: new Date().toISOString(),
  });
});

app.use('/webhook/cowork', coworkRouter);
app.use('/webhook/whatsapp', whatsappRoutes);
app.use('/webhook', webhookRoutes);
app.use('/twa', twaRouter);

// Stats d'utilisation LLM
app.get('/stats/llm', async (req, res) => {
  const days = parseInt(req.query.days as string) || 7;
  const stats = await getUsageStats(days);
  res.json(stats);
});

// Endpoint de test pour le briefing matin (déclenchement manuel)
app.get('/briefing', async (_req, res) => {
  try {
    await generateAndSendBriefing('nico');
    res.json({ success: true, message: 'Briefing envoyé sur Telegram' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Route temporaire OAuth Google — affiche le code pour le copier
app.get('/auth/google/callback', (req, res) => {
  const code = req.query.code as string;
  const error = req.query.error as string;
  if (error) {
    return res.send(`<h2>❌ Erreur : ${error}</h2>`);
  }
  if (!code) {
    return res.send('<h2>❌ Pas de code reçu</h2>');
  }
  res.send(`
    <h2>✅ Code Google reçu !</h2>
    <p>Copie ce code et colle-le dans le terminal :</p>
    <textarea rows="4" cols="80" onclick="this.select()">${code}</textarea>
    <br><br>
    <button onclick="navigator.clipboard.writeText('${code}')">📋 Copier</button>
  `);
});

// Ancien endpoint pour rétro-compatibilité (sera déprécié)
app.post('/dispatch', webhookRoutes);

// Error handler (toujours dernier)
app.use(errorHandler);

// Startup
async function start() {
  try {
    // Init database
    initDatabase();

    // Start crons
    startReminderChecker();
    startDailySynthesis();
    startMemoryCompressor();
    startHeartbeat();
    startMorningBriefing();

    // Start server
    app.listen(CONFIG.PORT, () => {
      console.log(`🚀 Dispatcher Mental v2.0.0`);
      console.log(`📡 Port: ${CONFIG.PORT}`);
      console.log(`🧠 Mode: ${CONFIG.NODE_ENV}`);
      console.log(`🔗 Endpoints:`);
      console.log(`   - GET  /health`);
      console.log(`   - GET  /webhook/test`);
      console.log(`   - GET  /briefing (test manuel)`);
      console.log(`   - POST /webhook/telegram`);
      console.log(`   - POST /webhook/cowork (mode avancé)`);
      console.log(`   - POST /dispatch (legacy)`);
    });
  } catch (err) {
    console.error('❌ Startup failed:', err);
    process.exit(1);
  }
}

start();
