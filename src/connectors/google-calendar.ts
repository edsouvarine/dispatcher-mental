import { google } from 'googleapis';
import { getOAuth2Client } from './google-auth.js';

export interface GoogleEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  organizer: string | null;
  description: string | null;
  source: 'google';
}

/**
 * Lire les événements Google Calendar sur une plage
 */
export async function getGoogleEvents({ startDate, endDate }: { startDate: string; endDate: string }): Promise<GoogleEvent[]> {
  const auth = getOAuth2Client();
  if (!auth) {
    throw new Error('Google auth not configured');
  }

  const calendar = google.calendar({ version: 'v3', auth });

  const result = await calendar.events.list({
    calendarId: 'primary',
    timeMin: new Date(startDate).toISOString(),
    timeMax: new Date(endDate).toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 50,
    timeZone: 'Europe/Paris'
  });

  return (result.data.items || [])
    .filter(e => e.status !== 'cancelled')
    .map(e => ({
      id: e.id!,
      title: e.summary || 'Sans titre',
      start: e.start?.dateTime || e.start?.date || '',
      end: e.end?.dateTime || e.end?.date || '',
      allDay: !!e.start?.date,
      location: e.location || null,
      organizer: e.organizer?.displayName || null,
      description: e.description?.substring(0, 100) || null,
      source: 'google' as const
    }));
}

export async function createGoogleEvent({ title, start, end, type, reminderMinutes }) {
  const auth = getOAuth2Client();
  if (!auth) {
    throw new Error('Google auth not configured');
  }
  
  const calendar = google.calendar({ version: 'v3', auth });
  
  const event = {
    summary: title,
    start: {
      dateTime: start,
      timeZone: 'Europe/Paris'
    },
    end: {
      dateTime: end,
      timeZone: 'Europe/Paris'
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: reminderMinutes || 15 }
      ]
    },
    description: type ? `Type: ${type}` : undefined
  };
  
  const result = await calendar.events.insert({
    calendarId: 'primary',
    requestBody: event
  });
  
  return {
    id: result.data.id,
    summary: result.data.summary,
    start: result.data.start,
    htmlLink: result.data.htmlLink
  };
}
