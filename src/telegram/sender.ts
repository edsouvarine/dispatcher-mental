import { CONFIG } from '../config/index.js';
import { mdToTelegramHtml } from './markdown-to-html.js';

export async function sendSandboxMessage(text: string) {
  const url = `https://api.telegram.org/bot${CONFIG.telegramBotToken}/sendMessage`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: CONFIG.sandboxChatId,
      text
    })
  });
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Telegram sandbox send failed: ${response.status} - ${error}`);
  }
  return response.json();
}

export async function sendTelegramMessage(text) {
  const url = `https://api.telegram.org/bot${CONFIG.telegramBotToken}/sendMessage`;
  
  console.log(JSON.stringify({
    level: 'info',
    event: 'telegram_send',
    chatId: CONFIG.telegramChatId,
    messageLength: text.length
  }));
  
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: CONFIG.telegramChatId,
      text: mdToTelegramHtml(text),
      parse_mode: 'HTML'
    })
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Telegram send failed: ${response.status} - ${error}`);
  }
  
  return response.json();
}

export async function sendTelegramMessageWithButtons(text, buttons) {
  const url = `https://api.telegram.org/bot${CONFIG.telegramBotToken}/sendMessage`;
  
  const keyboard = {
    inline_keyboard: buttons.map(row =>
      row.map(btn => ({
        text: btn.text,
        callback_data: btn.data
      }))
    )
  };
  
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: CONFIG.telegramChatId,
      text: mdToTelegramHtml(text),
      parse_mode: 'HTML',
      reply_markup: keyboard
    })
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Telegram send failed: ${response.status} - ${error}`);
  }
  
  return response.json();
}
