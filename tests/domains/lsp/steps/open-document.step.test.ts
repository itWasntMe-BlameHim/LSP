import { describe, expect, it, vi } from 'vitest'

import type { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import type { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { OpenDocumentStep } from '../../../../src/domains/lsp/steps/open-document.step.js'

describe('OpenDocumentStep', () => {
  it('opens the document of the session through the service and passes the session on', async () => {
    const service = { openDocument: vi.fn(async () => {}) }
    const session = { input: { file: 'C:/Workspace/Repo/src/Pessoa.cs' }, server: {} as LspServer }

    const result = await new OpenDocumentStep(service as unknown as LspService).run(session)

    expect(service.openDocument).toHaveBeenCalledWith(session)
    expect(result).toBe(session)
  })
})
