/**
 * Connecteur Microsoft Graph - Mail
 * Séquence 08b: LECTURE-EMAILS
 */

import { getAccessToken } from './msgraph-auth.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

export interface OutlookEmail {
  id: string;
  subject: string;
  from: string;
  fromName: string;
  date: string;
  preview: string;
  isRead: boolean;
  importance: string;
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

/**
 * Lire les mails Outlook selon un filtre
 */
export async function getOutlookEmails({ 
  filter, 
  from, 
  limit = 10 
}: { 
  filter?: 'unread' | 'recent' | 'flagged' | 'from_contact'; 
  from?: string; 
  limit?: number;
}): Promise<OutlookEmail[]> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Outlook auth not configured');
  }

  let url = `${GRAPH_BASE}/me/messages?$top=${Math.min(limit, 20)}&$orderby=receivedDateTime desc`;
  url += '&$select=id,subject,from,receivedDateTime,isRead,bodyPreview,importance,flag,hasAttachments';

  // Construire le filtre OData
  const filters: string[] = [];
  if (filter === 'unread') filters.push('isRead eq false');
  if (filter === 'flagged') filters.push("flag/flagStatus eq 'flagged'");
  if (filter === 'recent') {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    filters.push(`receivedDateTime ge ${yesterday}`);
  }
  if (from) filters.push(`from/emailAddress/address eq '${from}'`);

  if (filters.length > 0) {
    url += `&$filter=${filters.join(' and ')}`;
  }

  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Outlook read error: ${error.error?.message || response.status}`);
  }

  const data = await response.json() as { value: any[] };
  return data.value.map(m => ({
    id: m.id,
    subject: m.subject,
    from: m.from?.emailAddress?.address || 'inconnu',
    fromName: m.from?.emailAddress?.name || '',
    date: m.receivedDateTime,
    preview: m.bodyPreview?.substring(0, 200) || '',
    isRead: m.isRead,
    importance: m.importance,
    flagged: m.flag?.flagStatus === 'flagged',
    hasAttachments: m.hasAttachments
  }));
}

/**
 * Chercher des mails Outlook par mots-clés
 */
export async function searchOutlookEmails({ 
  query, 
  limit = 5 
}: { 
  query: string; 
  limit?: number;
}): Promise<OutlookEmail[]> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Outlook auth not configured');
  }

  const url = `${GRAPH_BASE}/me/messages?$search="${encodeURIComponent(query)}"&$top=${limit}&$orderby=receivedDateTime desc&$select=id,subject,from,receivedDateTime,bodyPreview,importance`;

  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'ConsistencyLevel': 'eventual'
    }
  });

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Outlook search error: ${error.error?.message || response.status}`);
  }

  const data = await response.json() as { value: any[] };
  return data.value.map(m => ({
    id: m.id,
    subject: m.subject,
    from: m.from?.emailAddress?.address || 'inconnu',
    fromName: m.from?.emailAddress?.name || '',
    date: m.receivedDateTime,
    preview: m.bodyPreview?.substring(0, 300) || '',
    isRead: m.isRead,
    importance: m.importance,
    flagged: m.flag?.flagStatus === 'flagged',
    hasAttachments: m.hasAttachments
  }));
}

/**
 * Lire le contenu complet d'un mail (pour répondre de manière informée)
 */
export async function getOutlookEmailContent(messageId: string): Promise<EmailContent> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Outlook auth not configured');
  }

  const response = await fetch(`${GRAPH_BASE}/me/messages/${messageId}?$select=subject,from,body,receivedDateTime`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (!response.ok) {
    throw new Error(`Failed to read email content: ${response.status}`);
  }

  const m = await response.json() as { subject: string; from?: { emailAddress?: { address?: string } }; body?: { contentType?: string; content?: string }; receivedDateTime: string };
  
  // Extraire le texte brut du HTML si nécessaire
  let bodyText = m.body?.content || '';
  if (m.body?.contentType === 'html') {
    bodyText = bodyText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // Limiter à 1000 caractères pour ne pas exploser le contexte
  bodyText = bodyText.substring(0, 1000);

  return {
    id: messageId,
    subject: m.subject,
    from: m.from?.emailAddress?.address || 'inconnu',
    date: m.receivedDateTime,
    body: bodyText
  };
}
