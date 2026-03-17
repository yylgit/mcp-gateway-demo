require('dotenv').config();

const PORT = Number(process.env.PORT) || 3004;
const MCP_RESOURCE_URI = (process.env.MCP_RESOURCE_URI || `http://localhost:${PORT}`).replace(/\/$/, '');
const AUTH_ISSUER = (process.env.AUTH_ISSUER || MCP_RESOURCE_URI).replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET || 'demo-secret-change-in-production';

const SCOPES_SUPPORTED = ['mcp:read', 'mcp:write'];

function getProtectedResourceMetadataUrl() {
  return `${MCP_RESOURCE_URI}/.well-known/oauth-protected-resource`;
}

module.exports = {
  PORT,
  MCP_RESOURCE_URI,
  AUTH_ISSUER,
  JWT_SECRET,
  SCOPES_SUPPORTED,
  getProtectedResourceMetadataUrl,
};
