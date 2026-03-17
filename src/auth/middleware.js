const jwt = require('jsonwebtoken');
const config = require('../config');

const RESOURCE_METADATA_URL = config.getProtectedResourceMetadataUrl();
const DEFAULT_SCOPE = config.SCOPES_SUPPORTED[0] || 'mcp:read';
const SCOPE_STRING = config.SCOPES_SUPPORTED.join(' ');

/**
 * Send 401 with WWW-Authenticate per RFC 6750 / RFC9728.
 */
function send401(res, options = {}) {
  const scope = options.scope != null ? options.scope : DEFAULT_SCOPE;
  const header = [
    `Bearer resource_metadata="${RESOURCE_METADATA_URL}"`,
    `scope="${scope}"`,
  ].join(', ');
  res.set('WWW-Authenticate', header);
  res.status(401).json({ error: 'unauthorized', error_description: options.error_description || 'Authorization required' });
}

/**
 * Send 403 insufficient_scope with WWW-Authenticate.
 */
function send403InsufficientScope(res, options = {}) {
  const scope = options.scope != null ? options.scope : SCOPE_STRING;
  const parts = [
    'Bearer',
    `error="insufficient_scope"`,
    `scope="${scope}"`,
    `resource_metadata="${RESOURCE_METADATA_URL}"`,
  ];
  if (options.error_description) {
    parts.push(`error_description="${options.error_description}"`);
  }
  res.set('WWW-Authenticate', parts.join(', '));
  res.status(403).json({ error: 'insufficient_scope', error_description: options.error_description || 'Additional scope required' });
}

/**
 * Parse Authorization: Bearer <token> and validate JWT.
 * - Audience MUST match config.MCP_RESOURCE_URI (RFC 8707).
 * - Optionally require scope; if requiredScope is set and token scope doesn't include it, return 403.
 * Sets req.auth = { sub, scope, ... } on success.
 */
function bearerAuthMiddleware(requiredScope = null) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string' || !authHeader.toLowerCase().startsWith('bearer ')) {
      return send401(res);
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return send401(res);
    }

    let payload;
    try {
      payload = jwt.verify(token, config.JWT_SECRET, {
        algorithms: ['HS256'],
        audience: config.MCP_RESOURCE_URI,
        issuer: config.AUTH_ISSUER,
      });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return send401(res, { error_description: 'Token expired' });
      }
      if (err.name === 'JsonWebTokenError') {
        return send401(res, { error_description: 'Invalid token' });
      }
      return send401(res, { error_description: err.message });
    }

    const scope = payload.scope;
    const scopeList = typeof scope === 'string' ? scope.split(/\s+/).filter(Boolean) : Array.isArray(scope) ? scope : [];

    if (requiredScope && !scopeList.includes(requiredScope)) {
      return send403InsufficientScope(res, {
        scope: SCOPE_STRING,
        error_description: `Scope "${requiredScope}" required`,
      });
    }

    req.auth = {
      sub: payload.sub,
      scope: scopeList,
      ...payload,
    };
    next();
  };
}

module.exports = {
  send401,
  send403InsufficientScope,
  bearerAuthMiddleware,
};
