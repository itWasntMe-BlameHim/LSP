import { describe, expect, it } from 'vitest'

import { loadConfig, readEnv } from '../src/config.js'

const SAMPLE_ENV = new URL('./fixtures/config/sample.env', import.meta.url)

describe('readEnv', () => {
  it('reads the variables of the .env file', () => {
    expect(readEnv(SAMPLE_ENV, {})).toEqual({
      LSP_MCP_COMMAND: 'csharp-ls-fixture',
      LSP_MCP_REQUEST_TIMEOUT_MS: '5000',
      LSP_MCP_WARMUP: 'C:\\Workspace\\A|C:\\Workspace\\A\\A.sln;C:\\Workspace\\B',
    })
  })

  it('lets the real environment win over the .env file', () => {
    expect(readEnv(SAMPLE_ENV, { LSP_MCP_COMMAND: 'from-environment' }).LSP_MCP_COMMAND).toBe('from-environment')
  })

  it('treats a missing .env file as empty', () => {
    expect(readEnv(new URL('./fixtures/config/missing.env', import.meta.url), { PATH: 'x' })).toEqual({ PATH: 'x' })
  })

  it('feeds loadConfig, warm-up pairs included', () => {
    expect(loadConfig(readEnv(SAMPLE_ENV, {}))).toEqual({
      command: 'csharp-ls-fixture',
      readyTimeoutMs: 90_000,
      requestTimeoutMs: 5_000,
      warmUp: [
        { workspaceFolder: 'C:\\Workspace\\A', solution: 'C:\\Workspace\\A\\A.sln' },
        { workspaceFolder: 'C:\\Workspace\\B', solution: undefined },
      ],
    })
  })
})

describe('loadConfig', () => {
  it('uses the defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({ command: 'csharp-ls', readyTimeoutMs: 90_000, requestTimeoutMs: 60_000, warmUp: [] })
  })

  it('reads the environment variables', () => {
    const config = loadConfig({
      LSP_MCP_COMMAND: 'C:\\tools\\csharp-ls.exe',
      LSP_MCP_READY_TIMEOUT_MS: '120000',
      LSP_MCP_REQUEST_TIMEOUT_MS: '5000',
    })

    expect(config).toEqual({ command: 'C:\\tools\\csharp-ls.exe', readyTimeoutMs: 120_000, requestTimeoutMs: 5_000, warmUp: [] })
  })

  it('fails at boot on an invalid value', () => {
    expect(() => loadConfig({ LSP_MCP_REQUEST_TIMEOUT_MS: 'abc' })).toThrow(/Invalid configuration[\s\S]*LSP_MCP_REQUEST_TIMEOUT_MS/)
  })

  it('reads the warm-up pairs, with the solution optional', () => {
    const config = loadConfig({
      LSP_MCP_WARMUP: ' C:\\Workspace\\A | C:\\Workspace\\A\\A.sln ; C:\\Workspace\\B ;',
    })

    expect(config.warmUp).toEqual([
      { workspaceFolder: 'C:\\Workspace\\A', solution: 'C:\\Workspace\\A\\A.sln' },
      { workspaceFolder: 'C:\\Workspace\\B', solution: undefined },
    ])
  })

  it('fails at boot on a warm-up pair without workspaceFolder', () => {
    expect(() => loadConfig({ LSP_MCP_WARMUP: '|C:\\Workspace\\A\\A.sln' })).toThrow(
      /Invalid configuration[\s\S]*workspaceFolder is required in each pair[\s\S]*LSP_MCP_WARMUP/,
    )
  })

  it('fails at boot on a warm-up pair with more than workspaceFolder and solution', () => {
    expect(() => loadConfig({ LSP_MCP_WARMUP: 'C:\\A|C:\\A\\A.sln|extra' })).toThrow(/Invalid configuration[\s\S]*LSP_MCP_WARMUP/)
  })
})
