import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import { formatWorkspaceSymbols } from '../output/lsp.output.js'
import { workspaceSymbolShape, type WorkspaceSymbolInput } from '../schemas/target.schema.js'
import type { LspService, WorkspaceSymbols } from '../services/lsp.service.js'
import { LspRequestStep, type Answered } from '../steps/lsp-request.step.js'
import { ResolveTargetStep } from '../steps/resolve-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class WorkspaceSymbolTool extends BaseTool<typeof workspaceSymbolShape> {
  readonly name = 'workspace_symbol'
  readonly description = "Find declarations by full or partial name across one project, with file and line of each match. Use it when you don't know which file declares a type or member, then call document_symbol on that file for exact positions. Returns at most 100 matches (csharp-ls limit): a count of 100 means the list was cut — refine the query. Never crosses into another (workspaceFolder, solution) pair: search each repository separately."
  readonly schema = workspaceSymbolShape
  override readonly annotations = { readOnlyHint: true }
  private readonly pipeline: Pipeline<WorkspaceSymbolInput, Answered<WorkspaceSymbolInput, WorkspaceSymbols>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new ResolveTargetStep<WorkspaceSymbolInput>(service))
      .then(new StartServerStep<WorkspaceSymbolInput>(service))
      .then(
        new LspRequestStep<WorkspaceSymbolInput, WorkspaceSymbols>('Consultando workspace/symbol', (session, signal) =>
          service.workspaceSymbols(session, signal),
        ),
      )
  }

  protected async execute(input: WorkspaceSymbolInput, ctx: ToolContext): Promise<string> {
    const { server, result } = await this.pipeline.run(input, ctx)
    return formatWorkspaceSymbols(input.query, server, result)
  }
}
