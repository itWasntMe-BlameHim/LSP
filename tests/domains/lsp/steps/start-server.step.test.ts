import { describe, expect, it, vi } from 'vitest'

import { NullNotifier } from '../../../../src/core/notifier.js'
import { ToolContext } from '../../../../src/core/tool-context.js'
import type { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import type { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { StartServerStep } from '../../../../src/domains/lsp/steps/start-server.step.js'

describe('StartServerStep', () => {
  it('waits for the server with the tool signal and passes the session on', async () => {
    const service = { waitUntilReady: vi.fn(async () => {}) }
    const session = { input: {}, server: {} as LspServer }
    const ctx = new ToolContext(new NullNotifier(), new AbortController().signal)

    const result = await new StartServerStep(service as unknown as LspService).run(session, ctx)

    expect(service.waitUntilReady).toHaveBeenCalledWith(session, ctx.signal)
    expect(result).toBe(session)
  })

  it('propagates a failure while waiting', async () => {
    const service = { waitUntilReady: vi.fn(async () => Promise.reject(new Error('cancelled'))) }
    const ctx = new ToolContext(new NullNotifier(), new AbortController().signal)

    await expect(
      new StartServerStep(service as unknown as LspService).run({ input: {}, server: {} as LspServer }, ctx),
    ).rejects.toThrow('cancelled')
  })
})
