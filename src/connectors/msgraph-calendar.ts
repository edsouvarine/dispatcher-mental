import { getAccessToken } from './msgraph-auth.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

export async function createOutlookEvent({ title, start, end, type, reminderMinutes }) {
  const token = await getAccessToken();
  
  const event = {
    subject: title,
    start: {
      dateTime: start,
      timeZone: 'Europe/Paris'
    },
    end: {
      dateTime: end,
      timeZone: 'Europe/Paris'
    },
    reminderMinutesBeforeStart: reminderMinutes || 15,
    categories: type ? [type] : []
  };
  
  const response = await fetch(`${GRAPH_BASE}/me/events`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(event)
  });
  
  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Outlook Calendar error: ${error.error?.message || response.status}`);
  }

  const result = await response.json() as { id: string; subject: string; start: unknown; webLink: string };
  return {
    id: result.id,
    subject: result.subject,
    start: result.start,
    webLink: result.webLink
  };
}

export async function createOutlookDraft({ to, subject, body, importance }) {
  const token = await getAccessToken();
  
  const message = {
    subject: subject,
    body: {
      contentType: 'Text',
      content: body
    },
    toRecipients: [
      {
        emailAddress: { address: to }
      }
    ],
    importance: importance === 'urgent' ? 'high' : 'normal'
  };
  
  const response = await fetch(`${GRAPH_BASE}/me/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(message)
  });
  
  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Outlook Mail error: ${error.error?.message || response.status}`);
  }

  const result = await response.json() as { id: string; subject: string; webLink: string };
  return {
    id: result.id,
    subject: result.subject,
    webLink: result.webLink
  };
}
