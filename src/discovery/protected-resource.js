const config = require('../config');

/**
 * RFC9728 Protected Resource Metadata.
 * GET /.well-known/oauth-protected-resource
 * Optional: GET /.well-known/oauth-protected-resource/mcp
 */
function getProtectedResourceMetadata() {
  return {
    resource: config.MCP_RESOURCE_URI,
    authorization_servers: [config.AUTH_ISSUER],
    scopes_supported: config.SCOPES_SUPPORTED,
  };
}

function registerProtectedResourceRoutes(app) {
  app.get('/.well-known/oauth-protected-resource', (req, res) => {
    res.json(getProtectedResourceMetadata());
  });
  app.get('/.well-known/oauth-protected-resource/mcp', (req, res) => {
    res.json(getProtectedResourceMetadata());
  });
}

module.exports = {
  getProtectedResourceMetadata,
  registerProtectedResourceRoutes,
};
