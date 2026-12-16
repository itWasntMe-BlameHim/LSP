import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it } from 'vitest'

import { LspServer } from '../../../../src/domains/lsp/clients/lsp-server.client.js'
import { createLspTools } from '../../../../src/domains/lsp/index.js'
import { LspService } from '../../../../src/domains/lsp/services/lsp.service.js'
import { createServer } from '../../../../src/server.js'
import { FakeLspServer, type FakeLspOptions } from '../../../fakes/fake-lsp-server.js'

function loadFixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`../../../fixtures/lsp/${name}`, import.meta.url), 'utf8')) as T
}

const SAMPLE_CS = fileURLToPath(new URL('../../../fixtures/lsp/Sample.cs', import.meta.url))
const WORKSPACE = path.dirname(SAMPLE_CS)
const SOLUTION = path.join(WORKSPACE, 'Repo.sln')
const TARGET = { workspaceFolder: WORKSPACE, solution: SOLUTION }
const POSITION = { ...TARGET, file: SAMPLE_CS, line: 5, character: 23 }

const PESSOA = fileURLToPath('file:///C:/Workspace/Repo/src/Pessoa.cs')
const SERVICO = fileURLToPath('file:///C:/Workspace/Repo/src/PessoaServico.cs')

let service: LspService | null = null

afterEach(() => {
  service?.stopAll()
  service = null
})

async function connect(fakeOptions: FakeLspOptions = {}, readyTimeoutMs = 1_000) {
  const fake = new FakeLspServer(fakeOptions)
  service = new LspService(
    (target) => new LspServer(target, { command: 'csharp-ls', readyTimeoutMs, requestTimeoutMs: 1_000, spawn: fake.spawn }),
  )

  const server = createServer()
  createLspTools({ service }).forEach((tool) => tool.register(server))
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test-client', version: '0.0.0' })
  await client.connect(clientTransport)

  return { fake, client }
}

async function callText(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args })
  const [content] = result.content as { type: string; text: string }[]
  return { text: content?.text, isError: result.isError ?? false }
}

describe('lsp tools', () => {
  it('exposes the 7 tools with their contract and the server instructions', async () => {
    const { client } = await connect()

    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))

    expect(tools.map((tool) => tool.name)).toEqual([
      'document_symbol',
      'workspace_symbol',
      'definition',
      'references',
      'hover',
      'status',
      'restart',
    ])
    expect(byName.document_symbol?.inputSchema.required).toEqual(['workspaceFolder', 'file'])
    expect(byName.workspace_symbol?.inputSchema.required).toEqual(['workspaceFolder', 'query'])
    for (const name of ['definition', 'references', 'hover']) {
      expect(byName[name]?.inputSchema.required).toEqual(['workspaceFolder', 'file', 'line', 'character'])
    }
    expect(byName.restart?.inputSchema.required).toEqual(['workspaceFolder'])
    expect(byName.status?.inputSchema.required).toBeUndefined()
    expect(byName.definition?.inputSchema.properties?.line).toMatchObject({ type: 'integer', minimum: 1 })

    for (const name of ['document_symbol', 'workspace_symbol', 'definition', 'references', 'hover', 'status']) {
      expect(byName[name]?.annotations).toEqual({ readOnlyHint: true })
    }
    expect(byName.restart?.annotations).toEqual({ readOnlyHint: false, destructiveHint: false })

    expect(client.getInstructions()).toContain('LSP (csharp-ls) para repositórios C#.')
  })

  it('document_symbol opens the file and renders its symbol tree', async () => {
    const { fake, client } = await connect({
      handlers: { 'textDocument/documentSymbol': () => loadFixture('document-symbols.json') },
    })

    const { text } = await callText(client, 'document_symbol', { ...TARGET, file: SAMPLE_CS })

    expect(fake.spawns).toEqual([{ command: 'csharp-ls', args: ['--solution', SOLUTION], cwd: WORKSPACE }])
    expect(fake.messages('textDocument/didOpen')).toHaveLength(1)
    expect(fake.messages('textDocument/documentSymbol')[0]?.params).toEqual({
      textDocument: { uri: pathToFileURL(SAMPLE_CS).href },
    })
    expect(text).toBe(
      [
        SAMPLE_CS,
        'Bludata.Exemplo (Namespace) - Line 1',
        '  Pessoa (Class) - Line 3',
        '    Nome (Property) string - Line 5',
        '    Saudacao (Method) string Saudacao() - Line 7',
      ].join('\n'),
    )
  })

  it('workspace_symbol searches the target without opening files', async () => {
    const { fake, client } = await connect({
      handlers: { 'workspace/symbol': () => loadFixture('workspace-symbols.json') },
    })

    const { text } = await callText(client, 'workspace_symbol', { ...TARGET, query: 'Pessoa' })

    expect(fake.messages('workspace/symbol')[0]?.params).toEqual({ query: 'Pessoa' })
    expect(fake.messages('textDocument/didOpen')).toHaveLength(0)
    expect(text).toContain('3 symbol(s) matching "Pessoa":')
  })

  it('workspace_symbol ends with a warning when csharp-ls cut the list at 100', async () => {
    const [first] = loadFixture<{ location: unknown }[]>('workspace-symbols.json')
    const hundred = Array.from({ length: 100 }, (_, i) => ({ name: `Pessoa${i}`, kind: 5, location: first?.location }))
    const { client } = await connect({ handlers: { 'workspace/symbol': () => hundred } })

    const { text } = await callText(client, 'workspace_symbol', { ...TARGET, query: 'Pessoa' })

    expect(text?.startsWith('100 symbol(s) matching "Pessoa":')).toBe(true)
    expect(text?.split('\n').at(-1)).toBe('> Limite de output de 100 itens foi batido, ou seja, a lista foi cortada.')
  })

  it('workspace_symbol has no warning below the limit', async () => {
    const { client } = await connect({ handlers: { 'workspace/symbol': () => loadFixture('workspace-symbols.json') } })

    const { text } = await callText(client, 'workspace_symbol', { ...TARGET, query: 'Pessoa' })

    expect(text).not.toContain('Limite de output')
  })

  it('workspace_symbol names the target when nothing matches', async () => {
    const { client } = await connect({ handlers: { 'workspace/symbol': () => [] } })

    const { text } = await callText(client, 'workspace_symbol', { ...TARGET, query: 'Nada' })

    expect(text).toBe(
      `No symbol matching "Nada" in ${WORKSPACE} (Repo.sln). If that is unexpected, check status — the server may still be loading or may have died.`,
    )
  })

  it('definition sends the 0-based position and renders 1-based locations', async () => {
    const { fake, client } = await connect({
      handlers: { 'textDocument/definition': () => loadFixture('locations.json') },
    })

    const { text } = await callText(client, 'definition', POSITION)

    expect(fake.messages('textDocument/definition')[0]?.params).toEqual({
      textDocument: { uri: pathToFileURL(SAMPLE_CS).href },
      position: { line: 4, character: 22 },
    })
    expect(text).toBe(`${PESSOA}:5:23\n${SERVICO}:15:31`)
  })

  it('references includes the declaration unless told otherwise', async () => {
    const { fake, client } = await connect({
      handlers: { 'textDocument/references': () => loadFixture('locations.json') },
    })

    const { text } = await callText(client, 'references', POSITION)
    await callText(client, 'references', { ...POSITION, includeDeclaration: false })

    const [first, second] = fake.messages('textDocument/references')
    expect(first?.params.context).toEqual({ includeDeclaration: true })
    expect(second?.params.context).toEqual({ includeDeclaration: false })
    expect(text).toBe(['2 reference(s):', '', `${PESSOA}:5:23`, `${SERVICO}:15:31`].join('\n'))
  })

  it('hover renders the markup', async () => {
    const { client } = await connect({ handlers: { 'textDocument/hover': () => loadFixture('hover.json') } })

    const { text } = await callText(client, 'hover', POSITION)

    expect(text).toBe('```csharp\nstring Pessoa.Nome { get; set; }\n```')
  })

  it('status lists the servers started so far', async () => {
    const { client } = await connect()

    expect((await callText(client, 'status', {})).text).toBe(
      'No language server started yet. One starts on the first query for a given workspaceFolder/solution pair.',
    )

    await callText(client, 'workspace_symbol', { ...TARGET, query: 'x' })

    expect((await callText(client, 'status', {})).text).toBe(
      [`${WORKSPACE} [Repo.sln]`, '  state: ready, open files: 0', '  log: (none)'].join('\n'),
    )
  })

  it('restart respawns the server of the pair', async () => {
    const { fake, client } = await connect()
    await callText(client, 'workspace_symbol', { ...TARGET, query: 'x' })

    const { text } = await callText(client, 'restart', TARGET)

    expect(text).toBe(`Restarted ${WORKSPACE} [Repo.sln] — state: ready`)
    expect(fake.spawns).toHaveLength(2)
  })

  it('restart warms the server up invisibly: same steps, ready without the ready timeout', async () => {
    const { client } = await connect({ lazyLoad: true }, 60_000)
    const messages: (string | undefined)[] = []

    const result = await client.callTool({ name: 'restart', arguments: TARGET }, undefined, {
      onprogress: (event) => messages.push(event.message),
    })

    expect((result.content as { text: string }[])[0]?.text).toBe(`Restarted ${WORKSPACE} [Repo.sln] — state: ready`)
    expect(messages).toEqual(['Encerrando o csharp-ls atual', 'Iniciando csharp-ls e carregando a solution', 'Concluído'])
  })

  it('reports progress while it loads the solution and queries', async () => {
    const { client } = await connect({ handlers: { 'textDocument/hover': () => loadFixture('hover.json') } })
    const messages: (string | undefined)[] = []

    await client.callTool({ name: 'hover', arguments: POSITION }, undefined, {
      onprogress: (event) => messages.push(event.message),
    })

    expect(messages).toEqual([
      'Selecionando o csharp-ls do workspace',
      'Iniciando csharp-ls e carregando a solution',
      'Abrindo o arquivo no csharp-ls',
      'Consultando textDocument/hover',
      'Concluído',
    ])
  })

  it('answers with isError when the language server fails', async () => {
    const { client } = await connect({
      handlers: {
        'textDocument/hover': () => {
          throw new Error('Document not loaded')
        },
      },
    })

    expect(await callText(client, 'hover', POSITION)).toEqual({ text: 'Error: Document not loaded', isError: true })
  })

  it('answers with isError when csharp-ls cannot start', async () => {
    const { client } = await connect({ spawnError: 'spawn csharp-ls ENOENT' })

    const { text, isError } = await callText(client, 'workspace_symbol', { ...TARGET, query: 'x' })

    expect(isError).toBe(true)
    expect(text).toMatch(/^Error: csharp-ls is not running \(state: failed, exit code: null\)\. Last output: .*spawn error: spawn csharp-ls ENOENT/)
  })

  it('answers with isError when workspaceFolder is empty', async () => {
    const { client } = await connect()

    expect(await callText(client, 'workspace_symbol', { workspaceFolder: '', query: 'x' })).toEqual({
      text: 'Error: workspaceFolder is required.',
      isError: true,
    })
  })
})
