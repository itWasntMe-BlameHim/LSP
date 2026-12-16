import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  formatDefinition,
  formatDocumentSymbols,
  formatHover,
  formatReferences,
  formatRestart,
  formatStatus,
  formatWorkspaceSymbols,
} from '../../../../src/domains/lsp/output/lsp.output.js'
import type { LspDocumentSymbol, LspLocation, LspSymbolInformation } from '../../../../src/domains/lsp/clients/lsp-protocol.js'
import type { ServerStatus } from '../../../../src/domains/lsp/clients/lsp-server.client.js'

function loadFixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`../../../fixtures/lsp/${name}`, import.meta.url), 'utf8')) as T
}

const PESSOA = fileURLToPath('file:///C:/Workspace/Repo/src/Pessoa.cs')
const SERVICO = fileURLToPath('file:///C:/Workspace/Repo/src/PessoaServico.cs')

const TARGET = { workspaceFolder: 'C:\\Workspace\\Repo', solution: 'C:\\Workspace\\Repo\\Repo.sln' }

describe('formatDocumentSymbols', () => {
  it('renders hierarchical symbols as an indented tree with 1-based lines', () => {
    const symbols = loadFixture<LspDocumentSymbol[]>('document-symbols.json')

    expect(formatDocumentSymbols('C:\\Repo\\Pessoa.cs', symbols)).toBe(
      [
        'C:\\Repo\\Pessoa.cs',
        'Bludata.Exemplo (Namespace) - Line 1',
        '  Pessoa (Class) - Line 3',
        '    Nome (Property) string - Line 5',
        '    Saudacao (Method) string Saudacao() - Line 7',
      ].join('\n'),
    )
  })

  it('groups flat SymbolInformation by file', () => {
    const symbols = loadFixture<LspSymbolInformation[]>('workspace-symbols.json')

    expect(formatDocumentSymbols('C:\\Repo\\Pessoa.cs', symbols)).toBe(
      [
        'C:\\Repo\\Pessoa.cs',
        `${PESSOA}:`,
        '  Pessoa (Class) - Line 3',
        '  PessoaId (Property) - Line 12',
        '',
        `${SERVICO}:`,
        '  PessoaServico (Class) - Line 10',
        '',
      ].join('\n'),
    )
  })

  it('names unknown symbol kinds by number', () => {
    const symbols = [{ ...loadFixture<LspDocumentSymbol[]>('document-symbols.json')[0]!, kind: 99, children: [] }]

    expect(formatDocumentSymbols('x.cs', symbols)).toContain('Bludata.Exemplo (Kind 99) - Line 1')
  })

  it('points to status when there is nothing', () => {
    expect(formatDocumentSymbols('C:\\Repo\\Pessoa.cs', [])).toBe(
      'No symbols in C:\\Repo\\Pessoa.cs. The server may still be loading the solution — check status.',
    )
    expect(formatDocumentSymbols('C:\\Repo\\Pessoa.cs', null)).toContain('No symbols in')
  })
})

describe('formatWorkspaceSymbols', () => {
  it('counts and groups the matches by file', () => {
    const symbols = loadFixture<LspSymbolInformation[]>('workspace-symbols.json')

    expect(formatWorkspaceSymbols('Pessoa', TARGET, { symbols, truncated: false })).toBe(
      [
        '3 symbol(s) matching "Pessoa":',
        '',
        `${PESSOA}:`,
        '  Pessoa (Class) - Line 3',
        '  PessoaId (Property) - Line 12',
        '',
        `${SERVICO}:`,
        '  PessoaServico (Class) - Line 10',
        '',
      ].join('\n'),
    )
  })

  it('warns at the end when the list hit the csharp-ls limit and was cut', () => {
    const symbols = loadFixture<LspSymbolInformation[]>('workspace-symbols.json')

    const text = formatWorkspaceSymbols('Pessoa', TARGET, { symbols, truncated: true })

    expect(text.split('\n').at(-1)).toBe('> Limite de output de 100 itens foi batido, ou seja, a lista foi cortada.')
    expect(text.startsWith('3 symbol(s) matching "Pessoa":')).toBe(true)
  })

  it('names the workspace and solution searched when nothing matches', () => {
    expect(formatWorkspaceSymbols('Nada', TARGET, { symbols: [], truncated: false })).toBe(
      'No symbol matching "Nada" in C:\\Workspace\\Repo (Repo.sln). If that is unexpected, check status — the server may still be loading or may have died.',
    )
    expect(formatWorkspaceSymbols('Nada', { ...TARGET, solution: null }, { symbols: null, truncated: false })).toBe(
      'No symbol matching "Nada" in C:\\Workspace\\Repo. If that is unexpected, check status — the server may still be loading or may have died.',
    )
  })
})

describe('formatDefinition', () => {
  it('renders Location, Location[] and LocationLink[] as path:line:character', () => {
    const [first, second] = loadFixture<LspLocation[]>('locations.json')

    expect(formatDefinition(first!)).toBe(`${PESSOA}:5:23`)
    expect(formatDefinition([first!, second!])).toBe(`${PESSOA}:5:23\n${SERVICO}:15:31`)
    expect(
      formatDefinition([{ targetUri: first!.uri, targetRange: second!.range, targetSelectionRange: first!.range }]),
    ).toBe(`${PESSOA}:5:23`)
  })

  it('says so when there is no definition', () => {
    expect(formatDefinition(null)).toBe('No definition found at that position.')
    expect(formatDefinition([])).toBe('No definition found at that position.')
  })
})

describe('formatReferences', () => {
  it('counts and lists the references', () => {
    const locations = loadFixture<LspLocation[]>('locations.json')

    expect(formatReferences(locations)).toBe(['2 reference(s):', '', `${PESSOA}:5:23`, `${SERVICO}:15:31`].join('\n'))
  })

  it('says so when there are none', () => {
    expect(formatReferences([])).toBe('No references found at that position.')
  })
})

describe('formatHover', () => {
  it('renders MarkupContent, MarkedString and MarkedString[]', () => {
    expect(formatHover(loadFixture('hover.json'))).toBe('```csharp\nstring Pessoa.Nome { get; set; }\n```')
    expect(formatHover({ contents: 'plain' })).toBe('plain')
    expect(formatHover({ contents: ['a', { language: 'csharp', value: 'b' }] })).toBe('a\nb')
  })

  it('says so when there is nothing to show', () => {
    expect(formatHover(null)).toBe('No hover information at that position.')
  })
})

describe('formatStatus', () => {
  const running: ServerStatus = {
    workspaceFolder: 'C:\\Workspace\\Repo',
    solution: 'C:\\Workspace\\Repo\\Repo.sln',
    state: 'ready',
    exitCode: null,
    openFiles: 2,
    logs: ['Loading solution', 'Done'],
  }
  const dead: ServerStatus = { ...running, solution: null, state: 'exited', exitCode: 1, openFiles: 0, logs: [] }

  it('renders state, exit code, open files and the last log lines of each server', () => {
    expect(formatStatus([running, dead])).toBe(
      [
        'C:\\Workspace\\Repo [Repo.sln]',
        '  state: ready, open files: 2',
        '  log: Loading solution',
        '  log: Done',
        '',
        'C:\\Workspace\\Repo [no solution]',
        '  state: exited, exit code: 1, open files: 0',
        '  log: (none)',
      ].join('\n'),
    )
  })

  it('explains when no server started yet', () => {
    expect(formatStatus([])).toBe(
      'No language server started yet. One starts on the first query for a given workspaceFolder/solution pair.',
    )
  })

  it('confirms a restart', () => {
    expect(formatRestart(running)).toBe('Restarted C:\\Workspace\\Repo [Repo.sln] — state: ready')
    expect(formatRestart({ ...running, solution: null })).toBe('Restarted C:\\Workspace\\Repo — state: ready')
  })
})
