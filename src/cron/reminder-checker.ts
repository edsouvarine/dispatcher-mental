import { getPendingReminders, markReminderSent } from '../db/reminders.js';
import { sendTelegramMessage } from '../telegram/sender.js';

let intervalId = null;

export function startReminderChecker() {
  if (intervalId) {
    console.log(JSON.stringify({
      level: 'warn',
      event: 'reminder_checker_already_started'
    }));
    return;
  }
  
  console.log(JSON.stringify({
    level: 'info',
    event: 'reminder_checker_started',
    interval: '5min'
  }));
  
  intervalId = setInterval(async () => {
    try {
      const reminders = getPendingReminders();
      
      if (reminders.length > 0) {
        console.log(JSON.stringify({
          level: 'info',
          event: 'reminders_found',
          count: reminders.length
        }));
      }
      
      for (const reminder of reminders) {
        try {
          let text = `⏰ *Rappel :* ${reminder.message}`;
          if (reminder.context) {
            text += `\n📋 _${reminder.context}_`;
          }
          
          await sendTelegramMessage(text);
          markReminderSent(reminder.id);
          
          console.log(JSON.stringify({
            level: 'info',
            event: 'reminder_sent',
            reminderId: reminder.id
          }));
        } catch (err) {
          console.error(JSON.stringify({
            level: 'error',
            event: 'reminder_send_failed',
            reminderId: reminder.id,
            error: err.message
          }));
        }
      }
    } catch (err) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'reminder_checker_error',
        error: err.message
      }));
    }
  }, 5 * 60 * 1000); // 5 minutes
}

export function stopReminderChecker() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log(JSON.stringify({
      level: 'info',
      event: 'reminder_checker_stopped'
    }));
  }
}
