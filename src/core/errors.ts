import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { errorMessage } from '../utils/error-message.js'
import { logger } from './logger.js'

export class DomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = new.target.name
  }
}

export class CancelledError extends DomainError {
  constructor() {
    super('Request cancelled by the client.')
  }
}

export function toToolError(error: unknown): CallToolResult {
  const message = errorMessage(error)

  if (!(error instanceof DomainError)) logger.error('Unexpected tool error', error)

  return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true }
}
