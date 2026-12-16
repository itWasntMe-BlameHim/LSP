import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { LSP_INSTRUCTIONS } from './domains/lsp/index.js'

export function createServer(): McpServer {
  return new McpServer(
    { name: 'mcp-lsp', version: '0.1.0' },
    { capabilities: { tools: {} }, instructions: LSP_INSTRUCTIONS },
  )
}
