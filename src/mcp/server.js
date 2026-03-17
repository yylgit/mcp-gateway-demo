const path = require('path');
const sdkServerPath = path.join(__dirname, '..', '..', 'node_modules', '@modelcontextprotocol', 'sdk', 'dist', 'cjs', 'server');
const { McpServer } = require(path.join(sdkServerPath, 'mcp.js'));
const { z } = require('zod');

const mcpServer = new McpServer({
  name: 'mcp-gateway-demo',
  version: '1.0.0',
});

mcpServer.tool('echo', 'Echo back the message', {
  message: z.string().describe('Message to echo'),
}, async ({ message }) => {
  return { content: [{ type: 'text', text: String(message ?? '') }] };
});

module.exports = { mcpServer };
