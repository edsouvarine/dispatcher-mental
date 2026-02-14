import { google } from 'googleapis';
import { getOAuth2Client } from './google-auth.js';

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
