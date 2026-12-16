import type { Config } from './config.js'
import type { AnyTool } from './core/base-tool.js'
import { createLspTools } from './domains/lsp/index.js'
import { LspServer, spawnProcess } from './domains/lsp/clients/lsp-server.client.js'
import { LspService } from './domains/lsp/services/lsp.service.js'

export function buildTools(config: Config): AnyTool[] {
  const { warmUp, ...serverOptions } = config
  const service = new LspService((target) => new LspServer(target, { ...serverOptions, spawn: spawnProcess }))

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      service.stopAll()
      process.exit(0)
    })
  }

  service.warmUp(warmUp)

  return createLspTools({ service })
}
