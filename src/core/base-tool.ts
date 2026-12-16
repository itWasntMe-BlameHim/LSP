import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import type { z } from 'zod'

import { CancelledError, toToolError } from './errors.js'
import { McpNotifier } from './notifier.js'
import { ToolContext } from './tool-context.js'

export abstract class BaseTool<S extends z.ZodRawShape> {
  abstract readonly name: string
  abstract readonly description: string
  abstract readonly schema: S
  readonly annotations: ToolAnnotations = {}

  protected abstract execute(input: z.infer<z.ZodObject<S>>, ctx: ToolContext): Promise<string>

  register(server: McpServer): void {
    server.registerTool(
      this.name,
      {
        description: this.description,
        inputSchema: this.schema as z.ZodRawShape,
        annotations: this.annotations,
      },
      async (input, extra) => {
        const ctx = new ToolContext(new McpNotifier(extra), extra.signal)
        try {
          const text = await this.execute(input as z.infer<z.ZodObject<S>>, ctx)
          return { content: [{ type: 'text', text }] }
        } catch (error) {
          return toToolError(ctx.signal.aborted ? new CancelledError() : error)
        }
      },
    )
  }
}

export type AnyTool = BaseTool<z.ZodRawShape>
