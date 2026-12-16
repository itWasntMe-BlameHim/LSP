#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { buildTools } from './composition-root.js'
import { loadConfig } from './config.js'
import { logger } from './core/logger.js'
import { createServer } from './server.js'

try {
  const server = createServer()
  buildTools(loadConfig()).forEach((tool) => tool.register(server))
  await server.connect(new StdioServerTransport())
} catch (error) {
  logger.error('Failed to start', error)
  process.exit(1)
}
