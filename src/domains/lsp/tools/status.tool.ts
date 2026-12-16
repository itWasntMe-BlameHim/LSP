import { BaseTool } from '../../../core/base-tool.js'
import { formatStatus } from '../output/lsp.output.js'
import type { LspService } from '../services/lsp.service.js'

const statusShape = {}

export class StatusTool extends BaseTool<typeof statusShape> {
  readonly name = 'status'
  readonly description = 'List the language server processes this MCP server is holding, with their state, exit code and last output. Use it when a query returns nothing to tell "no match" apart from "server died".'
  readonly schema = statusShape
  override readonly annotations = { readOnlyHint: true }

  constructor(private readonly service: LspService) {
    super()
  }

  protected async execute(): Promise<string> {
    return formatStatus(this.service.status())
  }
}
