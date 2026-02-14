import * as msal from '@azure/msal-node';
import { CONFIG } from '../config/index.js';

let cca = null;

export function initMsGraphAuth() {
  if (!CONFIG.msGraphClientId || !CONFIG.msGraphClientSecret || !CONFIG.msGraphTenantId) {
    console.log(JSON.stringify({
      level: 'info',
      event: 'msgraph_auth_not_configured'
    }));
    return null;
  }
  
  const msalConfig = {
    auth: {
      clientId: CONFIG.msGraphClientId,
      clientSecret: CONFIG.msGraphClientSecret,
      authority: `https://login.microsoftonline.com/${CONFIG.msGraphTenantId}`
    }
  };
  
  cca = new msal.ConfidentialClientApplication(msalConfig);
  return cca;
}

export async function getAccessToken() {
  if (!cca) {
    initMsGraphAuth();
  }
  
  if (!cca) {
    throw new Error('MS Graph not configured');
  }
  
  try {
    const result = await cca.acquireTokenByClientCredential({
      scopes: ['https://graph.microsoft.com/.default']
    });
    return result.accessToken;
  } catch (err) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'msgraph_token_error',
      error: err.message
    }));
    throw new Error(`MS Graph auth failed: ${err.message}`);
  }
}
