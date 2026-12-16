import { describe, expect, it, vi } from 'vitest'

import type { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import type { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { ResolveTargetStep } from '../../../../src/domains/lsp/steps/resolve-target.step.js'

describe('ResolveTargetStep', () => {
  it('opens a session for the input through the service', async () => {
    const input = { workspaceFolder: 'C:/Workspace/Repo', query: 'Pessoa' }
    const session = { input, server: {} as LspServer }
    const service = { open: vi.fn(() => session) }

    const result = await new ResolveTargetStep<typeof input>(service as unknown as LspService).run(input)

    expect(service.open).toHaveBeenCalledWith(input)
    expect(result).toBe(session)
  })
})
