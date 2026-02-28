import { Router } from 'express';
import { buildContext } from '../llm/context-builder.js';
import { runAgenticLoop } from '../llm/agentic-loop.js';
import { saveFragment } from '../db/fragments.js';

const router = Router();

router.post('/', async (req, res) => {
  try {
    const { message, userId, timestamp } = req.body;
    
    // Validation
    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Message is required',
        timestamp: new Date().toISOString()
      });
    }
    
    const user = userId || 'anonymous';
    const time = timestamp || new Date().toISOString();
    
    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_received',
      userId: user,
      messageLength: message.length,
      timestamp: time
    }));
    
    // Build context
    const context = await buildContext(user, message);
    
    // === BOUCLE AGENTIC ===
    const result = await runAgenticLoop(message, context, user);
    
    // Save fragment
    const fragmentId = saveFragment({
      userId: user,
      messageText: message,
      parsedIntent: JSON.stringify(result.actions.map((a: {tool: string}) => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: (result.actions[0] as any)?.params?.domain || 'ambiguous',
      linkedProject: (result.actions.find((a: any) => a.params?.project) as any)?.params?.project || null
    });
    
    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_completed',
      fragmentId,
      actionsCount: result.actions.length,
      turns: result.turns,
      userId: user
    }));
    
    res.json({
      reply: result.reply,
      actions: result.actions,
      turns: result.turns,
      timestamp: new Date().toISOString()
    });
    
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'dispatch_error',
      error: err.message,
      stack: err.stack
    }));
    
    res.status(500).json({
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;
