import { Router } from 'express';
import { callLLM } from '../llm/client.js';
import { executeToolCalls } from '../llm/executor.js';
import { buildContext } from '../llm/context-builder.js';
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
    const context = buildContext(user);
    
    // Call LLM
    const llmResponse = await callLLM(message, context);
    
    // Execute tools
    const result = await executeToolCalls(llmResponse, user);
    
    // Save fragment
    const fragmentId = saveFragment({
      userId: user,
      messageText: message,
      parsedIntent: JSON.stringify(result.actions.map(a => a.tool)),
      actionsTaken: JSON.stringify(result.actions),
      domain: result.actions[0]?.params?.domain || 'ambiguous',
      linkedProject: result.actions.find(a => a.params?.project)?.params?.project || null
    });
    
    console.log(JSON.stringify({
      level: 'info',
      event: 'dispatch_completed',
      fragmentId,
      actionsCount: result.actions.length,
      userId: user
    }));
    
    res.json({
      reply: result.reply,
      actions: result.actions,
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
