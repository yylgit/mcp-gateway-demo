require('dotenv').config();
const express = require('express');
const cors = require('cors');
const config = require('./config');
const { registerProtectedResourceRoutes } = require('./discovery/protected-resource');
const { registerOAuthDiscoveryRoutes } = require('./oauth/discovery');
const { buildRegisterRoutes } = require('./oauth/register');
const { buildAuthorizeRoutes } = require('./oauth/authorize');
const { buildTokenRoutes } = require('./oauth/token');
const { bearerAuthMiddleware } = require('./auth/middleware');
const { createTransport } = require('./mcp/transport');
const { mcpServer } = require('./mcp/server');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

registerProtectedResourceRoutes(app);
registerOAuthDiscoveryRoutes(app);
buildRegisterRoutes(app);
buildAuthorizeRoutes(app);
buildTokenRoutes(app);

async function start() {
  const transport = createTransport();
  await mcpServer.connect(transport);

  app.post('/mcp', bearerAuthMiddleware(), (req, res, next) => {
    transport.handleRequest(req, res, req.body).catch(next);
  });
  app.get('/mcp', bearerAuthMiddleware(), (req, res, next) => {
    transport.handleRequest(req, res).catch(next);
  });

  app.use((err, req, res, next) => {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
  });

  app.listen(config.PORT, () => {
    console.log(`MCP server with authorization listening on http://localhost:${config.PORT}`);
    console.log(`  MCP endpoint:     http://localhost:${config.PORT}/mcp`);
    console.log(`  Resource metadata: http://localhost:${config.PORT}/.well-known/oauth-protected-resource`);
    console.log(`  Auth server:      http://localhost:${config.PORT}/.well-known/oauth-authorization-server`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
