import { pathToFileURL } from 'node:url'
import path from 'node:path'

import type {
  DefinitionResult,
  DocumentSymbolResult,
  HoverResult,
  ReferencesResult,
  WorkspaceSymbolResult,
} from '../clients/lsp-protocol.js'
import { WORKSPACE_SYMBOL_LIMIT, type LspServer, type ServerStatus, type ServerTarget } from '../clients/lsp-server.client.js'
import { MissingWorkspaceFolderError } from '../errors.js'
import type {
  DocumentSymbolInput,
  PositionInput,
  ReferencesInput,
  TargetInput,
  WorkspaceSymbolInput,
} from '../schemas/target.schema.js'

export interface Session<I> {
  input: I
  server: LspServer
}

export type CreateServer = (target: ServerTarget) => LspServer

export interface WorkspaceSymbols {
  symbols: WorkspaceSymbolResult
  truncated: boolean
}

export class LspService {
  private readonly servers = new Map<string, LspServer>()

  constructor(private readonly createServer: CreateServer) {}

  open<I extends TargetInput>(input: I): Session<I> {
    const normalized = normalize(input)
    return { input: normalized, server: this.serverFor(targetOf(normalized)) }
  }

  restart<I extends TargetInput>(input: I): Session<I> {
    const normalized = normalize(input)
    const target = targetOf(normalized)
    const key = keyOf(target)
    this.servers.get(key)?.stop()
    this.servers.delete(key)

    const server = this.serverFor(target)
    server.warmUp()
    return { input: normalized, server }
  }

  warmUp(targets: TargetInput[]): void {
    for (const target of targets) this.open(target).server.warmUp()
  }

  status(): ServerStatus[] {
    return [...this.servers.values()].map((server) => server.describe())
  }

  stopAll(): void {
    for (const server of this.servers.values()) server.stop()
    this.servers.clear()
  }

  async waitUntilReady(session: Session<unknown>, signal: AbortSignal): Promise<void> {
    await session.server.start(signal)
  }

  async openDocument(session: Session<{ file: string }>): Promise<void> {
    await session.server.openFile(session.input.file)
  }

  documentSymbols(session: Session<DocumentSymbolInput>, signal: AbortSignal): Promise<DocumentSymbolResult> {
    return session.server.call(
      'textDocument/documentSymbol',
      { textDocument: textDocument(session.input.file) },
      signal,
    )
  }

  async workspaceSymbols(session: Session<WorkspaceSymbolInput>, signal: AbortSignal): Promise<WorkspaceSymbols> {
    const symbols = await session.server.call<WorkspaceSymbolResult>('workspace/symbol', { query: session.input.query }, signal)
    return { symbols, truncated: (symbols?.length ?? 0) >= WORKSPACE_SYMBOL_LIMIT }
  }

  definition(session: Session<PositionInput>, signal: AbortSignal): Promise<DefinitionResult> {
    return session.server.call('textDocument/definition', positionParams(session.input), signal)
  }

  references(session: Session<ReferencesInput>, signal: AbortSignal): Promise<ReferencesResult> {
    return session.server.call(
      'textDocument/references',
      {
        ...positionParams(session.input),
        context: { includeDeclaration: session.input.includeDeclaration ?? true },
      },
      signal,
    )
  }

  hover(session: Session<PositionInput>, signal: AbortSignal): Promise<HoverResult> {
    return session.server.call('textDocument/hover', positionParams(session.input), signal)
  }

  private serverFor(target: ServerTarget): LspServer {
    const key = keyOf(target)
    const existing = this.servers.get(key)

    if (existing && existing.state !== 'exited' && existing.state !== 'failed') return existing

    const server = this.createServer(target)
    this.servers.set(key, server)
    return server
  }
}

function normalize<I extends TargetInput>(input: I): I {
  if (!input.workspaceFolder) throw new MissingWorkspaceFolderError()

  const normalized: TargetInput & { file?: unknown } = {
    ...input,
    workspaceFolder: path.resolve(input.workspaceFolder),
    solution: input.solution ? path.resolve(input.solution) : undefined,
  }
  if (typeof normalized.file === 'string') normalized.file = path.resolve(normalized.file)

  return normalized as I
}

function targetOf(input: TargetInput): ServerTarget {
  return { workspaceFolder: input.workspaceFolder, solution: input.solution ?? null }
}

function keyOf(target: ServerTarget): string {
  return `${target.workspaceFolder}|${target.solution ?? ''}`
}

function textDocument(file: string): { uri: string } {
  return { uri: pathToFileURL(file).href }
}

function positionParams(input: PositionInput) {
  return {
    textDocument: textDocument(input.file),
    position: { line: input.line - 1, character: input.character - 1 },
  }
}
