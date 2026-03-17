const path = require('path');
const sdkServerPath = path.join(__dirname, '..', '..', 'node_modules', '@modelcontextprotocol', 'sdk', 'dist', 'cjs', 'server');
const { StreamableHTTPServerTransport } = require(path.join(sdkServerPath, 'streamableHttp.js'));

/**
 * Create stateless Streamable HTTP transport for MCP.
 * Use with: transport.handleRequest(req, res, req.body) after auth middleware.
 */
function createTransport() {
  return new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
  });
}

module.exports = { createTransport };
