import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { HoverResult } from '../clients/lsp-protocol.js'
import { formatHover } from '../output/lsp.output.js'
import { positionShape, type PositionInput } from '../schemas/target.schema.js'
import type { LspService } from '../services/lsp.service.js'
import { LspRequestStep, type Answered } from '../steps/lsp-request.step.js'
import { OpenDocumentStep } from '../steps/open-document.step.js'
import { ResolveTargetStep } from '../steps/resolve-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class HoverTool extends BaseTool<typeof positionShape> {
  readonly name = 'hover'
  readonly description = 'Signature and type of the symbol at a position, plus its XML documentation when the code has it. line/character must point at the identifier. Cheaper than definition when you only need the type or signature.'
  readonly schema = positionShape
  override readonly annotations = { readOnlyHint: true }
  private readonly pipeline: Pipeline<PositionInput, Answered<PositionInput, HoverResult>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new ResolveTargetStep<PositionInput>(service))
      .then(new StartServerStep<PositionInput>(service))
      .then(new OpenDocumentStep<PositionInput>(service))
      .then(
        new LspRequestStep<PositionInput, HoverResult>('Consultando textDocument/hover', (session, signal) =>
          service.hover(session, signal),
        ),
      )
  }

  protected async execute(input: PositionInput, ctx: ToolContext): Promise<string> {
    const { result } = await this.pipeline.run(input, ctx)
    return formatHover(result)
  }
}
