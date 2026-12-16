import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

import { untilAborted } from '../../../utils/abort.js'
import { errorMessage } from '../../../utils/error-message.js'
import { LspNotRunningError, LspResponseError, LspTimeoutError } from '../errors.js'

const LOG_RING_SIZE = 40

export const WARM_UP_QUERY = 'zzzWarmUpNoMatchzzz'

export const WORKSPACE_SYMBOL_LIMIT = 100

export type SpawnProcess = (command: string, args: string[], options: { cwd: string }) => ChildProcessWithoutNullStreams

export const spawnProcess: SpawnProcess = (command, args, { cwd }) =>
  spawn(command, args, { cwd, stdio: 'pipe', windowsHide: true })

export interface LspServerOptions {
  command: string
  readyTimeoutMs: number
  requestTimeoutMs: number
  spawn: SpawnProcess
}

export interface ServerTarget {
  workspaceFolder: string
  solution: string | null
}

export type ServerState = 'stopped' | 'starting' | 'loading' | 'ready' | 'failed' | 'exited'

export interface ServerStatus {
  workspaceFolder: string
  solution: string | null
  state: ServerState
  exitCode: number | null
  openFiles: number
  logs: string[]
}

interface Pending {
  resolve(value: unknown): void
  reject(error: unknown): void
}

interface IncomingMessage {
  id?: number | string
  method?: string
  params?: { value?: { kind?: string }; message?: string }
  result?: unknown
  error?: { message?: string }
}

export class LspServer {
  readonly workspaceFolder: string
  readonly solution: string | null
  private child: ChildProcessWithoutNullStreams | null = null
  private buffer = Buffer.alloc(0)
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private readonly openFiles = new Set<string>()
  private readonly logs: string[] = []
  private currentState: ServerState = 'stopped'
  private exitCode: number | null = null
  private activeProgress = 0
  private readyPromise: Promise<void> | null = null
  private resolveReady: (() => void) | null = null
  private readyTimer: NodeJS.Timeout | null = null
  private warmUpOnInitialize = false

  constructor(
    target: ServerTarget,
    private readonly options: LspServerOptions,
  ) {
    this.workspaceFolder = target.workspaceFolder
    this.solution = target.solution
  }

  get state(): ServerState {
    return this.currentState
  }

  start(signal?: AbortSignal): Promise<void> {
    const ready = this.readyPromise ?? this.spawn()
    return signal ? untilAborted(ready, signal) : ready
  }

  warmUp(): void {
    this.warmUpOnInitialize = true
    void this.start()
  }

  private spawn(): Promise<void> {
    const { command } = this.options
    const args = this.solution ? ['--solution', this.solution] : []

    this.currentState = 'starting'
    const child = this.options.spawn(command, args, { cwd: this.workspaceFolder })
    this.child = child

    const ready = new Promise<void>((resolve) => {
      this.resolveReady = resolve
      this.readyTimer = setTimeout(() => this.markReady(), this.options.readyTimeoutMs)
    })
    this.readyPromise = ready

    child.on('error', (error) => {
      this.currentState = 'failed'
      this.log(`spawn error: ${error.message}`)
      this.failPending(error)
    })

    child.on('exit', (code, signal) => {
      this.currentState = 'exited'
      this.exitCode = code
      const reason = `${command} exited with code ${code}${signal ? ` (signal ${signal})` : ''}`
      this.log(reason)
      this.failPending(new LspNotRunningError(reason))
    })

    child.stdout.on('data', (chunk: Buffer) => this.onData(chunk))
    child.stderr.on('data', (chunk: Buffer) => this.log(chunk.toString('utf8').trim()))

    void this.initialize()

    return ready
  }

  private async initialize(): Promise<void> {
    const uri = pathToFileURL(this.workspaceFolder).href

    try {
      await this.request('initialize', {
        processId: process.pid,
        clientInfo: { name: 'mcp-lsp', version: '0.1.0' },
        rootPath: this.workspaceFolder,
        rootUri: uri,
        workspaceFolders: [{ uri, name: path.basename(this.workspaceFolder) }],
        initializationOptions: {},
        capabilities: {
          workspace: { workspaceFolders: false, configuration: false },
          window: { workDoneProgress: true },
          textDocument: {
            synchronization: { dynamicRegistration: false, didSave: true },
            documentSymbol: { hierarchicalDocumentSymbolSupport: true },
            definition: { linkSupport: true },
            hover: { contentFormat: ['plaintext', 'markdown'] },
          },
        },
      })

      this.notify('initialized', {})
      this.currentState = 'loading'

      if (this.warmUpOnInitialize) void this.request('workspace/symbol', { query: WARM_UP_QUERY }).catch(() => {})
    } catch (error) {
      this.currentState = 'failed'
      this.log(`initialize failed: ${errorMessage(error)}`)
    }
  }

  private markReady(): void {
    if (this.readyTimer) {
      clearTimeout(this.readyTimer)
      this.readyTimer = null
    }
    if (this.currentState !== 'failed' && this.currentState !== 'exited') this.currentState = 'ready'
    this.resolveReady?.()
    this.resolveReady = null
  }

  private log(line: string | undefined): void {
    if (!line) return
    for (const entry of line.split(/\r?\n/)) {
      if (!entry.trim()) continue
      this.logs.push(entry)
    }
    if (this.logs.length > LOG_RING_SIZE) this.logs.splice(0, this.logs.length - LOG_RING_SIZE)
  }

  private failPending(error: unknown): void {
    for (const { reject } of this.pending.values()) reject(error)
    this.pending.clear()
    this.markReady()
  }

  private send(payload: object): void {
    if (!this.child?.stdin.writable) throw new LspNotRunningError(`${this.options.command} is not running`)
    const body = Buffer.from(JSON.stringify(payload), 'utf8')
    this.child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`)
    this.child.stdin.write(body)
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params })
  }

  private request<R>(method: string, params: unknown, signal?: AbortSignal): Promise<R> {
    if (signal?.aborted) return Promise.reject(signal.reason)

    const id = this.nextId++
    const timeoutMs = this.options.requestTimeoutMs

    return new Promise<R>((resolve, reject) => {
      const settle = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        this.pending.delete(id)
      }

      const timer = setTimeout(() => {
        settle()
        reject(new LspTimeoutError(method, timeoutMs))
      }, timeoutMs)

      const onAbort = () => {
        settle()
        this.cancel(id)
        reject(signal?.reason)
      }

      this.pending.set(id, {
        resolve: (value) => {
          settle()
          resolve(value as R)
        },
        reject: (error) => {
          settle()
          reject(error)
        },
      })
      signal?.addEventListener('abort', onAbort, { once: true })

      try {
        this.send({ jsonrpc: '2.0', id, method, params })
      } catch (error) {
        settle()
        reject(error)
      }
    })
  }

  private cancel(id: number): void {
    try {
      this.notify('$/cancelRequest', { id })
    } catch {
      // Process already gone: nothing left to cancel.
    }
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk])

    for (;;) {
      const separator = this.buffer.indexOf('\r\n\r\n')
      if (separator === -1) return

      const header = this.buffer.subarray(0, separator).toString('ascii')
      const match = /content-length:\s*(\d+)/i.exec(header)

      if (!match) {
        this.buffer = this.buffer.subarray(separator + 4)
        continue
      }

      const length = Number(match[1])
      const start = separator + 4
      if (this.buffer.length < start + length) return

      const body = this.buffer.subarray(start, start + length).toString('utf8')
      this.buffer = this.buffer.subarray(start + length)

      let message: IncomingMessage
      try {
        message = JSON.parse(body) as IncomingMessage
      } catch {
        continue
      }

      this.dispatch(message)
    }
  }

  private dispatch(message: IncomingMessage): void {
    if (message.id !== undefined && message.method === undefined) {
      const entry = this.pending.get(Number(message.id))
      if (!entry) return
      if (message.error) entry.reject(new LspResponseError(message.error.message ?? 'LSP error'))
      else entry.resolve(message.result)
      return
    }

    if (message.id !== undefined && message.method !== undefined) {
      const result = message.method === 'workspace/configuration' ? [] : null
      this.send({ jsonrpc: '2.0', id: message.id, result })
      return
    }

    if (message.method === '$/progress') {
      const kind = message.params?.value?.kind
      if (kind === 'begin') this.activeProgress++
      if (kind === 'end') {
        this.activeProgress = Math.max(0, this.activeProgress - 1)
        if (this.activeProgress === 0) this.markReady()
      }
      return
    }

    if (message.method === 'window/logMessage' || message.method === 'window/showMessage') {
      this.log(message.params?.message)
    }
  }

  async openFile(file: string): Promise<void> {
    if (this.openFiles.has(file)) return

    const text = await readFile(file, 'utf8')

    this.notify('textDocument/didOpen', {
      textDocument: {
        uri: pathToFileURL(file).href,
        languageId: 'csharp',
        version: 1,
        text,
      },
    })

    this.openFiles.add(file)
  }

  async call<R>(method: string, params: unknown, signal?: AbortSignal): Promise<R> {
    await this.start(signal)
    if (this.currentState === 'exited' || this.currentState === 'failed') {
      throw new LspNotRunningError(
        `${this.options.command} is not running (state: ${this.currentState}, exit code: ${this.exitCode}). Last output: ${this.logs.slice(-3).join(' | ') || 'none'}`,
      )
    }
    return this.request<R>(method, params, signal)
  }

  stop(): void {
    if (this.readyTimer) clearTimeout(this.readyTimer)
    this.child?.kill()
    this.currentState = 'stopped'
    this.openFiles.clear()
  }

  describe(): ServerStatus {
    return {
      workspaceFolder: this.workspaceFolder,
      solution: this.solution,
      state: this.currentState,
      exitCode: this.exitCode,
      openFiles: this.openFiles.size,
      logs: this.logs.slice(-5),
    }
  }
}
