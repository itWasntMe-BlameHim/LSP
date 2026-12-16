import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { LspServer, WARM_UP_QUERY, WORKSPACE_SYMBOL_LIMIT } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import { MissingWorkspaceFolderError } from '../../../../src/domains/lsp/errors.js'
import { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { FakeLspServer, type FakeLspOptions } from '../../../fakes/fake-lsp-server.js'

const SAMPLE_CS = fileURLToPath(new URL('../../../fixtures/lsp/Sample.cs', import.meta.url))
const WORKSPACE = path.resolve('C:/Workspace/Repo')
const SOLUTION = path.join(WORKSPACE, 'Repo.sln')
const TARGET = { workspaceFolder: WORKSPACE, solution: SOLUTION }

let service: LspService | null = null

afterEach(() => {
  service?.stopAll()
  service = null
})

function setup(fakeOptions: FakeLspOptions = {}, readyTimeoutMs = 1_000) {
  const fake = new FakeLspServer(fakeOptions)
  service = new LspService(
    (target) => new LspServer(target, { command: 'csharp-ls', readyTimeoutMs, requestTimeoutMs: 1_000, spawn: fake.spawn }),
  )
  return { fake, service }
}

function signal(): AbortSignal {
  return new AbortController().signal
}

describe('LspService.open', () => {
  it('reuses one server per (workspaceFolder, solution) pair, comparing resolved paths', () => {
    const { service } = setup()

    const a = service.open({ workspaceFolder: 'C:/Workspace/Repo', solution: 'C:/Workspace/Repo/Repo.sln' })
    const b = service.open({ workspaceFolder: 'C:/Workspace/Repo/./', solution: 'C:/Workspace/Repo/../Repo/Repo.sln' })

    expect(b.server).toBe(a.server)
    expect(a.server.workspaceFolder).toBe(WORKSPACE)
    expect(a.server.solution).toBe(SOLUTION)
  })

  it('keeps a separate server for another solution in the same workspace', () => {
    const { service } = setup()

    const withSolution = service.open(TARGET)
    const withoutSolution = service.open({ workspaceFolder: WORKSPACE })

    expect(withoutSolution.server).not.toBe(withSolution.server)
    expect(withoutSolution.server.solution).toBeNull()
  })

  it('turns every path of the input absolute and keeps the other fields', () => {
    const { service } = setup()

    const { input } = service.open({ workspaceFolder: 'repo', solution: 'repo/Repo.sln', file: 'repo/./src/A.cs', line: 3, character: 7 })

    expect(input).toEqual({
      workspaceFolder: path.resolve('repo'),
      solution: path.resolve('repo/Repo.sln'),
      file: path.resolve('repo/src/A.cs'),
      line: 3,
      character: 7,
    })
  })

  it('rejects an empty workspaceFolder', () => {
    const { service } = setup()

    expect(() => service.open({ workspaceFolder: '' })).toThrow(MissingWorkspaceFolderError)
    expect(() => service.open({ workspaceFolder: '' })).toThrow('workspaceFolder is required.')
  })

  it('replaces a server whose process exited', async () => {
    const { fake, service } = setup()
    const first = service.open(TARGET).server
    await first.start()

    fake.exit(1)
    const second = service.open(TARGET).server

    expect(first.state).toBe('exited')
    expect(second).not.toBe(first)
  })
})

describe('LspService.restart', () => {
  it('stops the current server of the pair and hands back a new one', async () => {
    const { service } = setup()
    const first = service.open(TARGET).server
    await first.start()

    const second = service.restart({ workspaceFolder: 'C:/Workspace/Repo/', solution: 'C:/Workspace/Repo/Repo.sln' }).server

    expect(first.state).toBe('stopped')
    expect(second).not.toBe(first)
    expect(service.status()).toHaveLength(1)
  })

  it('warms the new server up, so it gets ready without waiting for the ready timeout', async () => {
    const { fake, service } = setup({ lazyLoad: true }, 60_000)

    const session = service.restart(TARGET)
    await service.waitUntilReady(session, signal())

    expect(session.server.state).toBe('ready')
    expect(fake.messages('workspace/symbol').map((message) => message.params)).toEqual([{ query: WARM_UP_QUERY }])
  })
})

describe('LspService.warmUp', () => {
  it('starts every pair and triggers its solution load without anyone waiting', async () => {
    const { fake, service } = setup({ lazyLoad: true }, 60_000)
    const pairs = [{ workspaceFolder: 'C:/Workspace/A', solution: 'C:/Workspace/A/A.sln' }, { workspaceFolder: 'C:/Workspace/B' }]

    service.warmUp(pairs)

    expect(fake.spawns.map((spawn) => spawn.args)).toEqual([['--solution', path.resolve('C:/Workspace/A/A.sln')], []])
    await Promise.all(pairs.map((pair) => service.waitUntilReady(service.open(pair), signal())))
    expect(service.status().map((status) => status.state)).toEqual(['ready', 'ready'])
    expect(fake.messages('workspace/symbol')).toHaveLength(2)
  })

  it('makes the next query on a warmed pair reuse the same server', () => {
    const { fake, service } = setup({ lazyLoad: true }, 60_000)

    service.warmUp([TARGET])
    const session = service.open({ ...TARGET, query: 'Pessoa' })

    expect(fake.spawns).toHaveLength(1)
    expect(service.status()).toHaveLength(1)
    expect(session.server.workspaceFolder).toBe(WORKSPACE)
  })
})

describe('LspService.status / stopAll', () => {
  it('lists and stops every server', async () => {
    const { service } = setup()
    const a = service.open({ workspaceFolder: 'C:/Workspace/A' }).server
    const b = service.open({ workspaceFolder: 'C:/Workspace/B' }).server
    await Promise.all([a.start(), b.start()])

    expect(service.status().map((status) => status.workspaceFolder)).toEqual([path.resolve('C:/Workspace/A'), path.resolve('C:/Workspace/B')])

    service.stopAll()

    expect(service.status()).toEqual([])
    expect([a.state, b.state]).toEqual(['stopped', 'stopped'])
  })
})

describe('LspService.waitUntilReady', () => {
  it('spawns csharp-ls for the solution and waits until it loaded', async () => {
    const { fake, service } = setup()
    const session = service.open(TARGET)

    await service.waitUntilReady(session, signal())

    expect(fake.spawns).toEqual([{ command: 'csharp-ls', args: ['--solution', SOLUTION], cwd: WORKSPACE }])
    expect(session.server.state).toBe('ready')
  })

  it('stops waiting when the signal aborts', async () => {
    const { service } = setup({ autoReady: false })
    const controller = new AbortController()
    const session = service.open(TARGET)

    const wait = service.waitUntilReady(session, controller.signal)
    controller.abort(new Error('cancelled by client'))

    await expect(wait).rejects.toThrow('cancelled by client')
  })
})

describe('LspService.openDocument', () => {
  it('opens the file of the input on the server', async () => {
    const { fake, service } = setup()
    const session = service.open({ ...TARGET, file: SAMPLE_CS })
    await service.waitUntilReady(session, signal())

    await service.openDocument(session)

    await expect.poll(() => fake.messages('textDocument/didOpen')).toHaveLength(1)
    expect(fake.messages('textDocument/didOpen')[0]?.params.textDocument.uri).toBe(pathToFileURL(SAMPLE_CS).href)
  })
})

describe('LspService queries', () => {
  const POSITION = { ...TARGET, file: SAMPLE_CS, line: 5, character: 23 }
  const LSP_POSITION = { textDocument: { uri: pathToFileURL(SAMPLE_CS).href }, position: { line: 4, character: 22 } }

  async function query<R>(fakeOptions: FakeLspOptions, run: (service: LspService) => Promise<R>) {
    const { fake, service } = setup(fakeOptions)
    return { fake, result: await run(service) }
  }

  it('documentSymbols asks for the symbols of the file', async () => {
    const { fake, result } = await query({ handlers: { 'textDocument/documentSymbol': () => [{ name: 'Pessoa' }] } }, (service) =>
      service.documentSymbols(service.open({ ...TARGET, file: SAMPLE_CS }), signal()),
    )

    expect(fake.messages('textDocument/documentSymbol')[0]?.params).toEqual({ textDocument: { uri: pathToFileURL(SAMPLE_CS).href } })
    expect(result).toEqual([{ name: 'Pessoa' }])
  })

  it('workspaceSymbols searches by the query', async () => {
    const { fake, result } = await query({ handlers: { 'workspace/symbol': () => [] } }, (service) =>
      service.workspaceSymbols(service.open({ ...TARGET, query: 'Pessoa' }), signal()),
    )

    expect(fake.messages('workspace/symbol')[0]?.params).toEqual({ query: 'Pessoa' })
    expect(result).toEqual({ symbols: [], truncated: false })
  })

  it('workspaceSymbols flags a result that hit the csharp-ls limit as cut', async () => {
    const hundred = Array.from({ length: WORKSPACE_SYMBOL_LIMIT }, (_, i) => ({ name: `Pessoa${i}` }))
    const { result } = await query({ handlers: { 'workspace/symbol': () => hundred } }, (service) =>
      service.workspaceSymbols(service.open({ ...TARGET, query: 'Pessoa' }), signal()),
    )

    expect(result.symbols).toHaveLength(100)
    expect(result.truncated).toBe(true)
  })

  it('workspaceSymbols does not flag a result below the limit', async () => {
    const ninetyNine = Array.from({ length: WORKSPACE_SYMBOL_LIMIT - 1 }, (_, i) => ({ name: `Pessoa${i}` }))
    const { result } = await query({ handlers: { 'workspace/symbol': () => ninetyNine } }, (service) =>
      service.workspaceSymbols(service.open({ ...TARGET, query: 'Pessoa' }), signal()),
    )

    expect(result.truncated).toBe(false)
  })

  it('definition converts the 1-based editor position to the 0-based LSP one', async () => {
    const { fake } = await query({}, (service) => service.definition(service.open(POSITION), signal()))

    expect(fake.messages('textDocument/definition')[0]?.params).toEqual(LSP_POSITION)
  })

  it('references includes the declaration unless told otherwise', async () => {
    const { fake } = await query({}, async (service) => {
      await service.references(service.open(POSITION), signal())
      await service.references(service.open({ ...POSITION, includeDeclaration: false }), signal())
    })

    const [first, second] = fake.messages('textDocument/references')
    expect(first?.params).toEqual({ ...LSP_POSITION, context: { includeDeclaration: true } })
    expect(second?.params.context).toEqual({ includeDeclaration: false })
  })

  it('hover asks at the converted position', async () => {
    const { fake, result } = await query({ handlers: { 'textDocument/hover': () => ({ contents: 'string Nome' }) } }, (service) =>
      service.hover(service.open(POSITION), signal()),
    )

    expect(fake.messages('textDocument/hover')[0]?.params).toEqual(LSP_POSITION)
    expect(result).toEqual({ contents: 'string Nome' })
  })
})
