import { getAccessToken } from './msgraph-auth.js';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

export interface OutlookEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  organizer: string | null;
  showAs: string;
  source: 'outlook';
}

/**
 * Lire les événements Outlook Calendar sur une plage
 */
export async function getOutlookEvents({ startDate, endDate }: { startDate: string; endDate: string }): Promise<OutlookEvent[]> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Outlook auth not configured');
  }

  const start = new Date(startDate).toISOString();
  const end = new Date(endDate).toISOString();

  const url = `${GRAPH_BASE}/me/calendarView?startDateTime=${start}&endDateTime=${end}&$orderby=start/dateTime&$select=id,subject,start,end,location,isAllDay,isCancelled,organizer,showAs&$top=50`;

  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Prefer': 'outlook.timezone="Europe/Paris"'
    }
  });

  if (!response.ok) {
    const error = await response.json() as { error?: { message?: string } };
    throw new Error(`Outlook Calendar read error: ${error.error?.message || response.status}`);
  }

  const data = await response.json() as { value: any[] };

  return data.value
    .filter(e => !e.isCancelled)
    .map(e => ({
      id: e.id,
      title: e.subject,
      start: e.start.dateTime,
      end: e.end.dateTime,
      allDay: e.isAllDay,
      location: e.location?.displayName || null,
      organizer: e.organizer?.emailAddress?.name || null,
      showAs: e.showAs,
      source: 'outlook' as const
    }));
}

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
