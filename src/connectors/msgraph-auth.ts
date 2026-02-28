import * as msal from '@azure/msal-node';

let cca = null;

export function initMsGraphAuth() {
  const clientId     = process.env.MS_GRAPH_CLIENT_ID;
  const clientSecret = process.env.MS_GRAPH_CLIENT_SECRET;
  const tenantId     = process.env.MS_GRAPH_TENANT_ID;

  if (!clientId || !clientSecret || !tenantId) {
    console.log(JSON.stringify({
      level: 'info',
      event: 'msgraph_auth_not_configured'
    }));
    return null;
  }

  const msalConfig = {
    auth: {
      clientId,
      clientSecret,
      authority: `https://login.microsoftonline.com/${tenantId}`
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
