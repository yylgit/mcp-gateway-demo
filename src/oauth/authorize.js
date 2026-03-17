const crypto = require('crypto');
const config = require('../config');
const { storeCode } = require('./store');

const ALLOWED_REDIRECT_URIS = [
  'http://localhost:3000/callback',
  'http://127.0.0.1:3000/callback',
  'http://localhost:3000/oauth/callback',
  'http://127.0.0.1:3000/oauth/callback',
];

function validateRedirectUri(redirectUri, clientId) {
  if (ALLOWED_REDIRECT_URIS.includes(redirectUri)) return true;
  if (redirectUri && (redirectUri.startsWith('http://localhost:') || redirectUri.startsWith('http://127.0.0.1:'))) {
    return true;
  }
  return false;
}

function buildAuthorizeRoutes(app) {
  app.get('/oauth/authorize', (req, res) => {
    const {
      response_type,
      client_id,
      redirect_uri,
      scope,
      state,
      code_challenge,
      code_challenge_method,
      resource,
    } = req.query;

    if (response_type !== 'code') {
      return res.status(400).json({ error: 'invalid_request', error_description: 'response_type must be code' });
    }
    if (!client_id || !redirect_uri) {
      return res.status(400).json({ error: 'invalid_request', error_description: 'client_id and redirect_uri required' });
    }
    if (!validateRedirectUri(redirect_uri, client_id)) {
      return res.status(400).json({ error: 'invalid_request', error_description: 'redirect_uri not allowed' });
    }
    if (code_challenge_method && code_challenge_method !== 'S256') {
      return res.status(400).json({ error: 'invalid_request', error_description: 'code_challenge_method must be S256' });
    }
    if (!code_challenge) {
      return res.status(400).json({ error: 'invalid_request', error_description: 'code_challenge required (PKCE)' });
    }

    const scopes = (scope && String(scope).trim()) ? String(scope).trim().split(/\s+/) : config.SCOPES_SUPPORTED;
    const resourceUri = resource ? String(resource).trim() : config.MCP_RESOURCE_URI;

    if (req.method === 'GET' && req.query.approve === 'yes') {
      const code = storeCode({
        client_id: String(client_id),
        redirect_uri: String(redirect_uri),
        code_challenge: String(code_challenge),
        code_challenge_method: code_challenge_method || 'S256',
        scope: scopes.join(' '),
        state: state != null ? String(state) : undefined,
        resource: resourceUri,
        sub: 'demo-user',
      });
      const sep = redirect_uri.includes('?') ? '&' : '?';
      const url = `${redirect_uri}${sep}code=${encodeURIComponent(code)}${state != null ? `&state=${encodeURIComponent(state)}` : ''}`;
      return res.redirect(302, url);
    }

    res.set('Content-Type', 'text/html; charset=utf-8');
    res.send(`
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Authorize</title></head>
<body>
  <h1>Authorize application</h1>
  <p>Client: <code>${String(client_id).slice(0, 60)}${String(client_id).length > 60 ? '...' : ''}</code></p>
  <p>Scope: ${scopes.join(', ')}</p>
  <p>Resource: ${resourceUri}</p>
  <form method="get" action="/oauth/authorize">
    ${Object.entries(req.query).map(([k, v]) => `<input type="hidden" name="${k}" value="${String(v).replace(/"/g, '&quot;')}">`).join('\n    ')}
    <input type="hidden" name="approve" value="yes">
    <button type="submit">Approve</button>
  </form>
  <p><a href="/oauth/authorize?${new URLSearchParams(req.query).toString()}&approve=yes">Approve (link)</a></p>
</body>
</html>
    `);
  });
}

module.exports = { buildAuthorizeRoutes };