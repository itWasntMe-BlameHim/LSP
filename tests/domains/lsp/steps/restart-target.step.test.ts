import { describe, expect, it, vi } from 'vitest'

import type { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import type { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { RestartTargetStep } from '../../../../src/domains/lsp/steps/restart-target.step.js'

describe('RestartTargetStep', () => {
  it('restarts the server of the input through the service', async () => {
    const input = { workspaceFolder: 'C:/Workspace/Repo' }
    const session = { input, server: {} as LspServer }
    const service = { restart: vi.fn(() => session) }

    const result = await new RestartTargetStep<typeof input>(service as unknown as LspService).run(input)

    expect(service.restart).toHaveBeenCalledWith(input)
    expect(result).toBe(session)
  })
})
