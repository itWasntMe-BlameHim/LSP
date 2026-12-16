import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { LspServer, WARM_UP_QUERY, type LspServerOptions } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import { LspNotRunningError, LspResponseError, LspTimeoutError } from '../../../../src/domains/lsp/errors.js'
import { FakeLspServer, frame, HANG, type FakeLspOptions } from '../../../fakes/fake-lsp-server.js'

const SAMPLE_CS = fileURLToPath(new URL('../../../fixtures/lsp/Sample.cs', import.meta.url))
const WORKSPACE = path.resolve('C:/Workspace/Repo')
const SOLUTION = path.join(WORKSPACE, 'Repo.sln')

function setup(fakeOptions: FakeLspOptions = {}, options: Partial<LspServerOptions> = {}) {
  const fake = new FakeLspServer(fakeOptions)
  const server = new LspServer(
    { workspaceFolder: WORKSPACE, solution: SOLUTION },
    { command: 'csharp-ls', readyTimeoutMs: 1_000, requestTimeoutMs: 1_000, spawn: fake.spawn, ...options },
  )
  return { fake, server }
}

function until(condition: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const poll = () => (condition() ? resolve() : setTimeout(poll, 1))
    poll()
  })
}

describe('LspServer', () => {
  it('spawns csharp-ls for the solution and runs the initialize handshake', async () => {
    const { fake, server } = setup()

    await server.start()

    expect(fake.spawns).toEqual([{ command: 'csharp-ls', args: ['--solution', SOLUTION], cwd: WORKSPACE }])
    expect(fake.messages('initialize')[0]?.params).toMatchObject({
      rootUri: pathToFileURL(WORKSPACE).href,
      workspaceFolders: [{ uri: pathToFileURL(WORKSPACE).href, name: 'Repo' }],
    })
    expect(fake.messages('initialized')).toHaveLength(1)
    expect(server.state).toBe('ready')
  })

  it('spawns without --solution when none is given', async () => {
    const fake = new FakeLspServer()
    const server = new LspServer(
      { workspaceFolder: WORKSPACE, solution: null },
      { command: 'csharp-ls', readyTimeoutMs: 1_000, requestTimeoutMs: 1_000, spawn: fake.spawn },
    )

    await server.start()

    expect(fake.spawns[0]?.args).toEqual([])
  })

  it('spawns only once across concurrent starts', async () => {
    const { fake, server } = setup()

    await Promise.all([server.start(), server.start(), server.call('workspace/symbol', { query: 'x' })])

    expect(fake.spawns).toHaveLength(1)
  })

  it('becomes ready after readyTimeoutMs when the server never reports progress', async () => {
    const { server } = setup({ autoReady: false }, { readyTimeoutMs: 20 })

    await server.start()

    expect(server.state).toBe('ready')
  })

  it('without warm-up, a csharp-ls that loads lazily is only ready when the ready timeout expires', async () => {
    const { fake, server } = setup({ lazyLoad: true }, { readyTimeoutMs: 60_000 })

    const outcome = await Promise.race([
      server.start().then(() => 'ready'),
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 200)),
    ])

    expect(outcome).toBe('still waiting')
    expect(fake.messages('workspace/symbol')).toHaveLength(0)
    server.stop()
  })

  it('warmUp triggers the solution load right after the handshake with a throwaway query', async () => {
    const { fake, server } = setup({ lazyLoad: true }, { readyTimeoutMs: 60_000 })

    server.warmUp()
    await server.start()

    expect(server.state).toBe('ready')
    expect(fake.received.slice(0, 3).map((message) => message.method)).toEqual(['initialize', 'initialized', 'workspace/symbol'])
    expect(fake.messages('workspace/symbol')[0]?.params).toEqual({ query: WARM_UP_QUERY })
  })

  it('warmUp discards a failed warm-up query', async () => {
    const { fake, server } = setup(
      {
        lazyLoad: true,
        handlers: {
          'workspace/symbol': () => {
            throw new Error('not ready')
          },
        },
      },
      { readyTimeoutMs: 60_000 },
    )

    server.warmUp()
    await server.start()
    await until(() => fake.messages('workspace/symbol').length === 1)

    expect(server.state).toBe('ready')
  })

  it('warmUp has no effect once the process is already up', async () => {
    const { fake, server } = setup()
    await server.start()

    server.warmUp()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(fake.spawns).toHaveLength(1)
    expect(fake.messages('workspace/symbol')).toHaveLength(0)
  })

  it('returns the result of a request', async () => {
    const { fake, server } = setup({ handlers: { 'workspace/symbol': ({ query }) => [{ name: query }] } })

    const result = await server.call('workspace/symbol', { query: 'Pessoa' })

    expect(result).toEqual([{ name: 'Pessoa' }])
    expect(fake.messages('workspace/symbol')[0]?.params).toEqual({ query: 'Pessoa' })
  })

  it('reassembles messages split across chunks and splits messages sharing a chunk', async () => {
    const { fake, server } = setup({ handlers: { 'test/a': () => HANG, 'test/b': () => HANG } })
    await server.start()

    const a = server.call('test/a', {})
    const b = server.call('test/b', {})
    await until(() => fake.messages('test/b').length === 1)
    const [idA, idB] = [fake.messages('test/a')[0]?.id, fake.messages('test/b')[0]?.id]

    const first = frame({ jsonrpc: '2.0', id: idA, result: 'é-a' })
    const second = frame({ jsonrpc: '2.0', id: idB, result: 'b' })
    const bytes = Buffer.concat([first, second])
    fake.write(bytes.subarray(0, 10))
    fake.write(bytes.subarray(10, first.length + 5))
    fake.write(bytes.subarray(first.length + 5))

    await expect(a).resolves.toBe('é-a')
    await expect(b).resolves.toBe('b')
  })

  it('answers requests coming from the server', async () => {
    const { fake, server } = setup()
    await server.start()

    fake.send({ id: 900, method: 'workspace/configuration', params: { items: [] } })
    fake.send({ id: 901, method: 'client/registerCapability', params: {} })
    await until(() => fake.received.filter((message) => message.method === undefined).length === 2)

    const answers = fake.received.filter((message) => message.method === undefined)
    expect(answers).toEqual([
      { jsonrpc: '2.0', id: 900, result: [] },
      { jsonrpc: '2.0', id: 901, result: null },
    ])
  })

  it('rejects with LspResponseError when the server answers with an error', async () => {
    const { server } = setup({
      handlers: {
        'textDocument/hover': () => {
          throw new Error('Document not found')
        },
      },
    })

    const call = server.call('textDocument/hover', {})

    await expect(call).rejects.toBeInstanceOf(LspResponseError)
    await expect(call).rejects.toThrow('Document not found')
  })

  it('rejects with LspTimeoutError when the server does not answer in time', async () => {
    const { server } = setup({ handlers: { 'workspace/symbol': () => HANG } }, { requestTimeoutMs: 20 })

    const call = server.call('workspace/symbol', { query: 'x' })

    await expect(call).rejects.toBeInstanceOf(LspTimeoutError)
    await expect(call).rejects.toThrow('workspace/symbol timed out after 20ms')
  })

  it('cancels the request on the server when the signal aborts', async () => {
    const { fake, server } = setup({ handlers: { 'textDocument/references': () => HANG } })
    await server.start()
    const controller = new AbortController()

    const call = server.call('textDocument/references', {}, controller.signal)
    await until(() => fake.messages('textDocument/references').length === 1)
    controller.abort(new Error('cancelled by client'))

    await expect(call).rejects.toThrow('cancelled by client')
    await until(() => fake.messages('$/cancelRequest').length === 1)
    expect(fake.messages('$/cancelRequest')[0]?.params).toEqual({ id: fake.messages('textDocument/references')[0]?.id })
  })

  it('stops waiting for the solution when the signal aborts, without killing the process', async () => {
    const { fake, server } = setup({ autoReady: false }, { readyTimeoutMs: 60_000 })
    const controller = new AbortController()

    const start = server.start(controller.signal)
    controller.abort(new Error('cancelled by client'))

    await expect(start).rejects.toThrow('cancelled by client')
    expect(fake.spawns).toHaveLength(1)
    server.stop()
  })

  it('fails pending requests and later calls when the process exits', async () => {
    const { fake, server } = setup({ handlers: { 'workspace/symbol': () => HANG } })
    await server.start()

    const pending = server.call('workspace/symbol', { query: 'x' })
    await until(() => fake.messages('workspace/symbol').length === 1)
    fake.stderr('fatal: out of memory\n')
    await until(() => server.describe().logs.length === 1)
    fake.exit(1)

    await expect(pending).rejects.toBeInstanceOf(LspNotRunningError)
    await expect(pending).rejects.toThrow('csharp-ls exited with code 1')
    await expect(server.call('workspace/symbol', { query: 'x' })).rejects.toThrow(
      'csharp-ls is not running (state: exited, exit code: 1). Last output: fatal: out of memory | csharp-ls exited with code 1',
    )
  })

  it('reports a process that could not be spawned', async () => {
    const { server } = setup({ spawnError: 'spawn csharp-ls ENOENT' })

    const call = server.call('workspace/symbol', { query: 'x' })

    await expect(call).rejects.toBeInstanceOf(LspNotRunningError)
    await expect(call).rejects.toThrow(/csharp-ls is not running \(state: failed, exit code: null\)\. Last output: .*spawn error: spawn csharp-ls ENOENT/)
  })

  it('opens each file once with didOpen', async () => {
    const { fake, server } = setup()
    await server.start()

    await server.openFile(SAMPLE_CS)
    await server.openFile(SAMPLE_CS)
    await until(() => fake.messages('textDocument/didOpen').length === 1)

    const [didOpen] = fake.messages('textDocument/didOpen')
    expect(didOpen?.params.textDocument).toMatchObject({ uri: pathToFileURL(SAMPLE_CS).href, languageId: 'csharp', version: 1 })
    expect(didOpen?.params.textDocument.text).toContain('public class Pessoa')
    expect(server.describe().openFiles).toBe(1)
  })

  it('keeps the server log messages and stderr in describe()', async () => {
    const { fake, server } = setup()
    await server.start()

    fake.send({ method: 'window/logMessage', params: { type: 3, message: 'Loading solution' } })
    fake.stderr('warning: AutoMapper 13.0.1\r\n\r\nsecond line\n')
    await until(() => server.describe().logs.length === 3)

    expect(server.describe()).toMatchObject({
      workspaceFolder: WORKSPACE,
      solution: SOLUTION,
      state: 'ready',
      exitCode: null,
      logs: ['Loading solution', 'warning: AutoMapper 13.0.1', 'second line'],
    })
  })

  it('stop() kills the process', async () => {
    const { server } = setup()
    await server.start()

    server.stop()

    expect(server.state).toBe('stopped')
  })
})
