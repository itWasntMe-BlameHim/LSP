import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

import { z } from 'zod'

const ENV_FILE = new URL('../.env', import.meta.url)

export function readEnv(file: URL | string, overrides: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  let fromFile: NodeJS.ProcessEnv = {}
  try {
    fromFile = parseEnv(readFileSync(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return { ...fromFile, ...overrides }
}

const WarmUpSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(';')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => pair.split('|').map((part) => part.trim()) as [string, string?]),
  )
  .pipe(z.array(z.tuple([z.string().min(1, 'workspaceFolder is required in each pair'), z.string().min(1).optional()])))
  .transform((pairs) => pairs.map(([workspaceFolder, solution]) => ({ workspaceFolder, solution })))

const ConfigSchema = z
  .object({
    LSP_MCP_COMMAND: z.string().min(1).default('csharp-ls'),
    LSP_MCP_READY_TIMEOUT_MS: z.coerce.number().int().positive().default(90_000),
    LSP_MCP_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    LSP_MCP_WARMUP: WarmUpSchema,
  })
  .transform((env) => ({
    command: env.LSP_MCP_COMMAND,
    readyTimeoutMs: env.LSP_MCP_READY_TIMEOUT_MS,
    requestTimeoutMs: env.LSP_MCP_REQUEST_TIMEOUT_MS,
    warmUp: env.LSP_MCP_WARMUP,
  }))

export type Config = z.output<typeof ConfigSchema>

export function loadConfig(env: NodeJS.ProcessEnv = readEnv(ENV_FILE)): Config {
  const parsed = ConfigSchema.safeParse(env)
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`)
  return parsed.data
}
