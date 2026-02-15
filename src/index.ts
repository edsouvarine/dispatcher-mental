import express from 'express';
import { CONFIG } from './config/index.js';
import { logger } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import webhookRoutes from './routes/webhook.js';
import { initDatabase } from './db/init.js';
import { startReminderChecker } from './cron/reminder-checker.js';
import { startDailySynthesis } from './cron/daily-synthesis.js';
import { startMemoryCompressor } from './cron/memory-compressor.js';
import { startHeartbeat } from './cron/heartbeat.js';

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

app.use('/webhook', webhookRoutes);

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

    // Start server
    app.listen(CONFIG.PORT, () => {
      console.log(`🚀 Dispatcher Mental v2.0.0`);
      console.log(`📡 Port: ${CONFIG.PORT}`);
      console.log(`🧠 Mode: ${CONFIG.NODE_ENV}`);
      console.log(`🔗 Endpoints:`);
      console.log(`   - GET  /health`);
      console.log(`   - GET  /webhook/test`);
      console.log(`   - POST /webhook/telegram`);
      console.log(`   - POST /dispatch (legacy)`);
    });
  } catch (err) {
    console.error('❌ Startup failed:', err);
    process.exit(1);
  }
}

start();
