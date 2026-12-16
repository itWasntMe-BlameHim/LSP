import { describe, expect, it, vi } from 'vitest'

import { NullNotifier } from '../../../../src/core/notifier.js'
import { ToolContext } from '../../../../src/core/tool-context.js'
import type { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import { LspRequestStep } from '../../../../src/domains/lsp/steps/lsp-request.step.js'

describe('LspRequestStep', () => {
  it('runs the query with the session and the tool signal, attaching the result', async () => {
    const query = vi.fn(async () => [{ name: 'Pessoa' }])
    const session = { input: { query: 'Pessoa' }, server: {} as LspServer }
    const ctx = new ToolContext(new NullNotifier(), new AbortController().signal)
    const step = new LspRequestStep('Consultando workspace/symbol', query)

    const result = await step.run(session, ctx)

    expect(step.label).toBe('Consultando workspace/symbol')
    expect(query).toHaveBeenCalledWith(session, ctx.signal)
    expect(result).toEqual({ ...session, result: [{ name: 'Pessoa' }] })
  })
})
