import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

import type { SpawnProcess } from '../../src/domains/lsp/clients/lsp-server.client.js'

export interface LspMessage {
  jsonrpc: '2.0'
  id?: number | string
  method?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- params livres: o fake aceita qualquer método LSP
  params?: any
  result?: unknown
  error?: { code: number; message: string }
}

export const HANG = Symbol('hang')

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- params livres: o fake aceita qualquer método LSP
export type Handler = (params: any) => unknown

export interface FakeLspOptions {
  handlers?: Record<string, Handler>
  autoReady?: boolean
  lazyLoad?: boolean
  spawnError?: string
}

class FakeProcess extends EventEmitter {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  killed = false
  initialized = false
  loaded = false

  kill(): boolean {
    if (this.killed) return false
    this.killed = true
    this.stdin.end()
    setImmediate(() => this.emit('exit', null, 'SIGTERM'))
    return true
  }
}

export class FakeLspServer {
  readonly received: LspMessage[] = []
  readonly spawns: { command: string; args: string[]; cwd: string }[] = []
  private readonly handlers: Record<string, Handler>
  private readonly autoReady: boolean
  private readonly lazyLoad: boolean
  private readonly spawnError: string | undefined
  private current: FakeProcess | null = null

  constructor(options: FakeLspOptions = {}) {
    this.handlers = { initialize: () => ({ capabilities: {} }), ...options.handlers }
    this.autoReady = options.autoReady ?? true
    this.lazyLoad = options.lazyLoad ?? false
    this.spawnError = options.spawnError
  }

  readonly spawn: SpawnProcess = (command, args, { cwd }) => {
    this.spawns.push({ command, args, cwd })
    const child = new FakeProcess()
    this.current = child

    if (this.spawnError) {
      const message = this.spawnError
      child.stdin.destroy()
      setImmediate(() => child.emit('error', new Error(message)))
    } else {
      this.listen(child)
    }

    return child as unknown as ChildProcessWithoutNullStreams
  }

  messages(method: string): LspMessage[] {
    return this.received.filter((message) => message.method === method)
  }

  send(message: Omit<LspMessage, 'jsonrpc'>): void {
    this.write(frame({ jsonrpc: '2.0', ...message }))
  }

  write(bytes: Buffer): void {
    this.process().stdout.write(bytes)
  }

  stderr(text: string): void {
    this.process().stderr.write(text)
  }

  exit(code: number): void {
    this.process().emit('exit', code, null)
  }

  private process(): FakeProcess {
    if (!this.current) throw new Error('fake csharp-ls was never spawned')
    return this.current
  }

  private listen(child: FakeProcess): void {
    let buffer = Buffer.alloc(0)

    child.stdin.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])

      for (;;) {
        const separator = buffer.indexOf('\r\n\r\n')
        if (separator === -1) return
        const length = Number(/Content-Length: (\d+)/.exec(buffer.subarray(0, separator).toString('ascii'))?.[1])
        const start = separator + 4
        if (buffer.length < start + length) return
        const message = JSON.parse(buffer.subarray(start, start + length).toString('utf8')) as LspMessage
        buffer = buffer.subarray(start + length)
        setImmediate(() => void this.handle(message, child))
      }
    })
  }

  private async handle(message: LspMessage, child: FakeProcess): Promise<void> {
    this.received.push(message)
    const reply = (payload: Omit<LspMessage, 'jsonrpc'>) => child.stdout.write(frame({ jsonrpc: '2.0', ...payload }))

    if (message.method === 'initialized') {
      child.initialized = true
      if (this.autoReady && !this.lazyLoad) this.load(child, reply)
      return
    }

    if (message.id === undefined || message.method === undefined) return

    if (this.lazyLoad && child.initialized && !child.loaded) this.load(child, reply)

    const handler = this.handlers[message.method]
    try {
      const result = handler ? await handler(message.params) : null
      if (result === HANG) return
      reply({ id: message.id, result })
    } catch (error) {
      reply({ id: message.id, error: { code: -32603, message: (error as Error).message } })
    }
  }

  private load(child: FakeProcess, reply: (payload: Omit<LspMessage, 'jsonrpc'>) => void): void {
    child.loaded = true
    reply({ method: '$/progress', params: { token: 'load', value: { kind: 'begin', title: 'Loading' } } })
    reply({ method: '$/progress', params: { token: 'load', value: { kind: 'end' } } })
  }
}

export function frame(message: LspMessage): Buffer {
  const body = Buffer.from(JSON.stringify(message), 'utf8')
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body])
}
