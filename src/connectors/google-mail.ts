import { google } from 'googleapis';
import { getOAuth2Client } from './google-auth.js';

export async function createGmailDraft({ to, subject, body }) {
  const auth = getOAuth2Client();
  if (!auth) {
    throw new Error('Google auth not configured');
  }
  
  const gmail = google.gmail({ version: 'v1', auth });
  
  const message = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    body
  ].join('\n');
  
  const encodedMessage = Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  
  const result = await gmail.users.drafts.create({
    userId: 'me',
    requestBody: {
      message: {
        raw: encodedMessage
      }
    }
  });
  
  return {
    id: result.data.id,
    messageId: result.data.message?.id
  };
}
