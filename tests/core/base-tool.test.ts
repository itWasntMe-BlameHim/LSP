import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { BaseTool } from '../../src/core/base-tool.js'
import { DomainError } from '../../src/core/errors.js'
import type { ToolContext } from '../../src/core/tool-context.js'

const shape = { mode: z.enum(['ok', 'domain', 'bug', 'progress', 'wait']) }

let markWaiting = () => {}

class ProbeTool extends BaseTool<typeof shape> {
  readonly name = 'probe'
  readonly description = 'Test tool.'
  readonly schema = shape
  override readonly annotations = { readOnlyHint: true }

  protected async execute(input: z.infer<z.ZodObject<typeof shape>>, ctx: ToolContext): Promise<string> {
    if (input.mode === 'domain') throw new DomainError('Nota 42 não existe.')
    if (input.mode === 'bug') throw new TypeError('boom')
    if (input.mode === 'progress') await ctx.notifier.progress(1, 2, 'halfway')
    if (input.mode === 'wait') {
      await new Promise((_, reject) => {
        ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason), { once: true })
        markWaiting()
      })
    }
    return `mode=${input.mode}`
  }
}

async function connect() {
  const server = new McpServer({ name: 'test', version: '0.0.0' })
  new ProbeTool().register(server)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test-client', version: '0.0.0' })
  await client.connect(clientTransport)
  return client
}

describe('BaseTool', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('registers name, schema and annotations', async () => {
    const client = await connect()

    const { tools } = await client.listTools()

    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({
      name: 'probe',
      description: 'Test tool.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', required: ['mode'] },
    })
  })

  it('wraps the execute result as text content', async () => {
    const client = await connect()

    const result = await client.callTool({ name: 'probe', arguments: { mode: 'ok' } })

    expect(result).toEqual({ content: [{ type: 'text', text: 'mode=ok' }] })
  })

  it('turns a DomainError into isError without logging', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = await connect()

    const result = await client.callTool({ name: 'probe', arguments: { mode: 'domain' } })

    expect(result).toEqual({ content: [{ type: 'text', text: 'Error: Nota 42 não existe.' }], isError: true })
    expect(stderr).not.toHaveBeenCalled()
  })

  it('turns an unexpected error into isError and logs it to stderr', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = await connect()

    const result = await client.callTool({ name: 'probe', arguments: { mode: 'bug' } })

    expect(result).toEqual({ content: [{ type: 'text', text: 'Error: boom' }], isError: true })
    expect(stderr).toHaveBeenCalledOnce()
  })

  it('treats a request cancelled by the client as expected, without logging', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = await connect()
    const controller = new AbortController()
    const waiting = new Promise<void>((resolve) => {
      markWaiting = resolve
    })

    const call = client.callTool({ name: 'probe', arguments: { mode: 'wait' } }, undefined, { signal: controller.signal })
    await waiting
    controller.abort(new Error('Request timed out'))

    await expect(call).rejects.toThrow()
    await client.ping()
    expect(stderr).not.toHaveBeenCalled()
  })

  it('forwards progress to the client when it asked for it', async () => {
    const client = await connect()
    const progress: unknown[] = []

    await client.callTool({ name: 'probe', arguments: { mode: 'progress' } }, undefined, {
      onprogress: (event) => progress.push(event),
    })

    expect(progress).toEqual([{ progress: 1, total: 2, message: 'halfway' }])
  })
})
