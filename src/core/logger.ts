export const logger = {
  error(message: string, error?: unknown): void {
    console.error(`[mcp-lsp] ${message}`, ...(error === undefined ? [] : [error]))
  },
}
