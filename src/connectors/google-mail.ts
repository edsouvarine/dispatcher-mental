import { google } from 'googleapis';
import { getOAuth2Client } from './google-auth.js';

export interface GmailEmail {
  id: string;
  subject: string;
  from: string;
  fromName: string;
  date: string;
  preview: string;
  isRead: boolean;
  flagged: boolean;
  hasAttachments: boolean;
}

export interface EmailContent {
  id: string;
  subject: string;
  from: string;
  date: string;
  body: string;
}

function getGmailClient() {
  const auth = getOAuth2Client();
  if (!auth) {
    throw new Error('Google auth not configured');
  }
  return google.gmail({ version: 'v1', auth });
}

/**
 * Lire les mails Gmail selon un filtre
 */
export async function getGmailEmails({ 
  filter, 
  from, 
  limit = 10 
}: { 
  filter?: 'unread' | 'recent' | 'flagged' | 'from_contact'; 
  from?: string; 
  limit?: number;
}): Promise<GmailEmail[]> {
  const gmail = getGmailClient();

  let query = '';
  if (filter === 'unread') query = 'is:unread';
  if (filter === 'recent') query = 'newer_than:1d';
  if (filter === 'flagged') query = 'is:starred';
  if (from) query += ` from:${from}`;

  const list = await gmail.users.messages.list({
    userId: 'me',
    q: query || undefined,
    maxResults: Math.min(limit, 20)
  });

  if (!list.data.messages || list.data.messages.length === 0) {
    return [];
  }

  const emails: GmailEmail[] = [];
  for (const msg of list.data.messages) {
    const detail = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id!,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date']
    });

    const headers = detail.data.payload?.headers || [];
    const getHeader = (name: string) => headers.find(h => h.name === name)?.value || '';
    const fromHeader = getHeader('From');

    emails.push({
      id: detail.data.id!,
      subject: getHeader('Subject'),
      from: fromHeader.includes('<') ? fromHeader.split('<')[1].replace('>', '') : fromHeader,
      fromName: fromHeader.split('<')[0].trim() || fromHeader,
      date: getHeader('Date'),
      preview: detail.data.snippet?.substring(0, 200) || '',
      isRead: !detail.data.labelIds?.includes('UNREAD'),
      flagged: detail.data.labelIds?.includes('STARRED'),
      hasAttachments: (detail.data.payload?.parts || []).some(p => !!p.filename)
    });
  }

  return emails;
}

/**
 * Chercher des mails Gmail par mots-clés
 */
export async function searchGmailEmails({ 
  query, 
  limit = 5 
}: { 
  query: string; 
  limit?: number;
}): Promise<GmailEmail[]> {
  const gmail = getGmailClient();

  const list = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults: limit
  });

  if (!list.data.messages || list.data.messages.length === 0) {
    return [];
  }

  const emails: GmailEmail[] = [];
  for (const msg of list.data.messages) {
    const detail = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id!,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date']
    });

    const headers = detail.data.payload?.headers || [];
    const getHeader = (name: string) => headers.find(h => h.name === name)?.value || '';
    const fromHeader = getHeader('From');

    emails.push({
      id: detail.data.id!,
      subject: getHeader('Subject'),
      from: fromHeader.includes('<') ? fromHeader.split('<')[1].replace('>', '') : fromHeader,
      fromName: fromHeader.split('<')[0].trim() || fromHeader,
      date: getHeader('Date'),
      preview: detail.data.snippet?.substring(0, 300) || '',
      isRead: !detail.data.labelIds?.includes('UNREAD'),
      flagged: detail.data.labelIds?.includes('STARRED'),
      hasAttachments: (detail.data.payload?.parts || []).some(p => !!p.filename)
    });
  }

  return emails;
}

/**
 * Lire le contenu complet d'un mail Gmail
 */
export async function getGmailEmailContent(messageId: string): Promise<EmailContent> {
  const gmail = getGmailClient();

  const detail = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'full'
  });

  const headers = detail.data.payload?.headers || [];
  const getHeader = (name: string) => headers.find(h => h.name === name)?.value || '';

  // Extraire le body texte
  let bodyText = '';
  const parts = detail.data.payload?.parts || [detail.data.payload];
  for (const part of parts) {
    if (part?.mimeType === 'text/plain' && part.body?.data) {
      bodyText = Buffer.from(part.body.data, 'base64').toString('utf-8');
      break;
    }
  }

  // Limiter à 1000 caractères
  bodyText = bodyText.substring(0, 1000);

  const fromHeader = getHeader('From');
  return {
    id: detail.data.id!,
    subject: getHeader('Subject'),
    from: fromHeader.includes('<') ? fromHeader.split('<')[1].replace('>', '') : fromHeader,
    date: getHeader('Date'),
    body: bodyText
  };
}

export async function createGmailDraft({ to, subject, body }: { to: string; subject: string; body: string }) {
  const gmail = getGmailClient();
  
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
