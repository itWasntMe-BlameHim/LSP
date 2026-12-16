import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import { formatRestart } from '../output/lsp.output.js'
import { targetShape, type TargetInput } from '../schemas/target.schema.js'
import type { LspService, Session } from '../services/lsp.service.js'
import { RestartTargetStep } from '../steps/restart-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class RestartTool extends BaseTool<typeof targetShape> {
  readonly name = 'restart'
  readonly description = 'Kill and respawn the language server for one (workspaceFolder, solution) pair. Use after changing a .csproj or when the server crashed.'
  readonly schema = targetShape
  override readonly annotations = { readOnlyHint: false, destructiveHint: false }
  private readonly pipeline: Pipeline<TargetInput, Session<TargetInput>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new RestartTargetStep<TargetInput>(service)).then(new StartServerStep<TargetInput>(service))
  }

  protected async execute(input: TargetInput, ctx: ToolContext): Promise<string> {
    const { server } = await this.pipeline.run(input, ctx)
    return formatRestart(server.describe())
  }
}
