const config = require('../config');

/**
 * RFC8414 OAuth 2.0 Authorization Server Metadata.
 * GET /.well-known/oauth-authorization-server
 * Optional: GET /.well-known/openid-configuration (with code_challenge_methods_supported for MCP clients)
 */
function getAuthorizationServerMetadata() {
  const issuer = config.AUTH_ISSUER;
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    response_types_supported: ['code'],
    scopes_supported: config.SCOPES_SUPPORTED,
    code_challenge_methods_supported: ['S256'],
    client_id_metadata_document_supported: true,
  };
}

function registerOAuthDiscoveryRoutes(app) {
  app.get('/.well-known/oauth-authorization-server', (req, res) => {
    res.json(getAuthorizationServerMetadata());
  });
  app.get('/.well-known/openid-configuration', (req, res) => {
    res.json({
      ...getAuthorizationServerMetadata(),
      // OpenID Connect Discovery compatibility; MCP clients check code_challenge_methods_supported
      code_challenge_methods_supported: ['S256'],
    });
  });
}

module.exports = {
  getAuthorizationServerMetadata,
  registerOAuthDiscoveryRoutes,
};
