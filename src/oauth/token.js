const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { consumeCode } = require('./store');

function verifyCodeChallenge(codeVerifier, codeChallenge, method) {
  if (method !== 'S256') return false;
  const hash = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return hash === codeChallenge;
}

function buildTokenRoutes(app) {
  app.post('/oauth/token', (req, res) => {
    const contentType = req.headers['content-type'] || '';
    let body = req.body;
    if (contentType.includes('application/x-www-form-urlencoded') && typeof body !== 'object') {
      body = {};
    }
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'invalid_request', error_description: 'Body must be JSON or form-urlencoded' });
    }

    const grant_type = body.grant_type || req.body?.grant_type;
    if (grant_type !== 'authorization_code') {
      return res.status(400).json({ error: 'unsupported_grant_type', error_description: 'Only authorization_code supported' });
    }

    const code = body.code || req.body?.code;
    const redirect_uri = body.redirect_uri || req.body?.redirect_uri;
    const client_id = body.client_id || req.body?.client_id;
    const code_verifier = body.code_verifier || req.body?.code_verifier;
    const resource = (body.resource || req.body?.resource || config.MCP_RESOURCE_URI).trim();

    if (!code || !redirect_uri || !client_id || !code_verifier) {
      return res.status(400).json({
        error: 'invalid_request',
        error_description: 'code, redirect_uri, client_id, code_verifier required',
      });
    }

    const stored = consumeCode(code);
    if (!stored) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'Code expired or invalid' });
    }
    if (stored.redirect_uri !== redirect_uri) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch' });
    }
    if (stored.client_id !== client_id) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'client_id mismatch' });
    }
    if (!verifyCodeChallenge(code_verifier, stored.code_challenge, stored.code_challenge_method || 'S256')) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'code_verifier invalid' });
    }

    const scope = stored.scope || config.SCOPES_SUPPORTED.join(' ');
    const now = Math.floor(Date.now() / 1000);
    const accessToken = jwt.sign(
      {
        sub: stored.sub || 'demo-user',
        scope,
        aud: resource,
        iss: config.AUTH_ISSUER,
        iat: now,
        exp: now + 3600,
      },
      config.JWT_SECRET,
      { algorithm: 'HS256' }
    );

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      scope,
    });
  });
}

module.exports = { buildTokenRoutes };