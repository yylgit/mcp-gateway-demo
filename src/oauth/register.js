const crypto = require('crypto');
const config = require('../config');

/**
 * RFC 7591 Dynamic Client Registration.
 * POST to registration_endpoint with JSON body; returns client_id and metadata.
 */
const registeredClients = new Map();

function buildRegisterRoutes(app) {
  app.post('/oauth/register', (req, res) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(400).json({
        error: 'invalid_request',
        error_description: 'Content-Type must be application/json',
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const redirect_uris = body.redirect_uris;
    if (!Array.isArray(redirect_uris) || redirect_uris.length === 0) {
      return res.status(400).json({
        error: 'invalid_request',
        error_description: 'redirect_uris (array, non-empty) is required',
      });
    }

    const client_id = crypto.randomUUID();
    const client_name = body.client_name || 'MCP Client';
    const grant_types = body.grant_types && Array.isArray(body.grant_types)
      ? body.grant_types
      : ['authorization_code'];
    const response_types = body.response_types && Array.isArray(body.response_types)
      ? body.response_types
      : ['code'];
    const token_endpoint_auth_method = body.token_endpoint_auth_method || 'none';
    const scopes = body.scope
      ? String(body.scope).trim().split(/\s+/).filter(Boolean)
      : config.SCOPES_SUPPORTED;

    const client = {
      client_id,
      client_name,
      redirect_uris,
      grant_types,
      response_types,
      token_endpoint_auth_method,
      scope: scopes.join(' '),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_secret_expires_at: 0,
    };

    if (token_endpoint_auth_method === 'client_secret_post' || token_endpoint_auth_method === 'client_secret_basic') {
      client.client_secret = crypto.randomBytes(24).toString('base64url');
    }

    registeredClients.set(client_id, client);

    res.status(201).json(client);
  });
}

module.exports = { buildRegisterRoutes, registeredClients };
