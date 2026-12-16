import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { WORKSPACE_SYMBOL_LIMIT, type ServerStatus } from '../clients/lsp-server.client.js'
import type {
  DefinitionResult,
  DocumentSymbolResult,
  HoverResult,
  LspDocumentSymbol,
  LspLocation,
  LspLocationLink,
  LspSymbolInformation,
  ReferencesResult,
} from '../clients/lsp-protocol.js'
import type { WorkspaceSymbols } from '../services/lsp.service.js'

const SYMBOL_KINDS = [
  null, 'File', 'Module', 'Namespace', 'Package', 'Class', 'Method', 'Property',
  'Field', 'Constructor', 'Enum', 'Interface', 'Function', 'Variable', 'Constant',
  'String', 'Number', 'Boolean', 'Array', 'Object', 'Key', 'Null', 'EnumMember',
  'Struct', 'Event', 'Operator', 'TypeParameter',
]

function kindName(kind: number): string {
  return SYMBOL_KINDS[kind] ?? `Kind ${kind}`
}

function toLocalPath(uri: string): string {
  try {
    return fileURLToPath(uri)
  } catch {
    return uri
  }
}

function describeTarget(target: { workspaceFolder: string; solution: string | null }, noSolution = ''): string {
  return `${target.workspaceFolder}${target.solution ? ` [${path.basename(target.solution)}]` : noSolution}`
}

function renderLocation(location: Partial<LspLocation & LspLocationLink>): string {
  const uri = location.uri ?? location.targetUri ?? ''
  const range = location.range ?? location.targetSelectionRange ?? location.targetRange
  const line = (range?.start?.line ?? 0) + 1
  const character = (range?.start?.character ?? 0) + 1
  return `${toLocalPath(uri)}:${line}:${character}`
}

function renderDocumentSymbols(symbols: LspDocumentSymbol[], depth = 0): string[] {
  const lines: string[] = []

  for (const symbol of symbols) {
    const indent = '  '.repeat(depth)
    const line = (symbol.range?.start?.line ?? 0) + 1
    const detail = symbol.detail ? ` ${symbol.detail}` : ''
    lines.push(`${indent}${symbol.name} (${kindName(symbol.kind)})${detail} - Line ${line}`)
    if (symbol.children?.length) lines.push(...renderDocumentSymbols(symbol.children, depth + 1))
  }

  return lines
}

function renderSymbolInformation(symbols: LspSymbolInformation[]): string[] {
  const byFile = new Map<string, string[]>()

  for (const symbol of symbols) {
    const location: Partial<LspLocation> = symbol.location ?? (symbol as Partial<LspLocation>)
    const file = toLocalPath(location.uri ?? '')
    const line = (location.range?.start?.line ?? 0) + 1
    const entries = byFile.get(file) ?? []
    entries.push(`  ${symbol.name} (${kindName(symbol.kind)}) - Line ${line}`)
    byFile.set(file, entries)
  }

  return [...byFile.entries()].flatMap(([file, entries]) => [`${file}:`, ...entries, ''])
}

function isHierarchical(symbols: LspDocumentSymbol[] | LspSymbolInformation[]): symbols is LspDocumentSymbol[] {
  return (symbols[0] as Partial<LspDocumentSymbol> | undefined)?.range !== undefined
}

export function formatDocumentSymbols(file: string, result: DocumentSymbolResult): string {
  if (!result?.length) return `No symbols in ${file}. The server may still be loading the solution — check status.`

  const lines = isHierarchical(result) ? renderDocumentSymbols(result) : renderSymbolInformation(result)

  return [file, ...lines].join('\n')
}

export function formatWorkspaceSymbols(
  query: string,
  target: { workspaceFolder: string; solution: string | null },
  { symbols, truncated }: WorkspaceSymbols,
): string {
  if (!symbols?.length) {
    const solution = target.solution ? ` (${path.basename(target.solution)})` : ''
    return `No symbol matching "${query}" in ${target.workspaceFolder}${solution}. If that is unexpected, check status — the server may still be loading or may have died.`
  }

  const lines = [`${symbols.length} symbol(s) matching "${query}":`, '', ...renderSymbolInformation(symbols)]
  if (truncated) lines.push(`> Limite de output de ${WORKSPACE_SYMBOL_LIMIT} itens foi batido, ou seja, a lista foi cortada.`)

  return lines.join('\n')
}

export function formatDefinition(result: DefinitionResult): string {
  const locations = Array.isArray(result) ? result : result ? [result] : []

  if (!locations.length) return 'No definition found at that position.'

  return locations.map(renderLocation).join('\n')
}

export function formatReferences(result: ReferencesResult): string {
  if (!result?.length) return 'No references found at that position.'

  return [`${result.length} reference(s):`, '', ...result.map(renderLocation)].join('\n')
}

export function formatHover(result: HoverResult): string {
  const contents = result?.contents

  if (!contents) return 'No hover information at that position.'

  if (typeof contents === 'string') return contents
  if (Array.isArray(contents)) return contents.map((entry) => (typeof entry === 'string' ? entry : entry.value)).join('\n')

  return contents.value ?? JSON.stringify(contents)
}

export function formatStatus(servers: ServerStatus[]): string {
  if (!servers.length) return 'No language server started yet. One starts on the first query for a given workspaceFolder/solution pair.'

  const blocks = servers.map((server) => {
    const header = describeTarget(server, ' [no solution]')
    const status = `  state: ${server.state}${server.exitCode !== null ? `, exit code: ${server.exitCode}` : ''}, open files: ${server.openFiles}`
    const logs = server.logs.length ? server.logs.map((line) => `  log: ${line}`) : ['  log: (none)']
    return [header, status, ...logs].join('\n')
  })

  return blocks.join('\n\n')
}

export function formatRestart(server: ServerStatus): string {
  return `Restarted ${describeTarget(server)} — state: ${server.state}`
}
