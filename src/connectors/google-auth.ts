import { google } from 'googleapis';
import { CONFIG } from '../config/index.js';

let oauth2Client = null;

export function initGoogleAuth() {
  if (!CONFIG.googleClientId || !CONFIG.googleClientSecret || !CONFIG.googleRefreshToken) {
    console.log(JSON.stringify({
      level: 'info',
      event: 'google_auth_not_configured'
    }));
    return null;
  }
  
  oauth2Client = new google.auth.OAuth2(
    CONFIG.googleClientId,
    CONFIG.googleClientSecret
  );
  
  oauth2Client.setCredentials({
    refresh_token: CONFIG.googleRefreshToken
  });
  
  return oauth2Client;
}

export function getOAuth2Client() {
  if (!oauth2Client) {
    initGoogleAuth();
  }
  return oauth2Client;
}
