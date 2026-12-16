import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { DefinitionResult } from '../clients/lsp-protocol.js'
import { formatDefinition } from '../output/lsp.output.js'
import { positionShape, type PositionInput } from '../schemas/target.schema.js'
import type { LspService } from '../services/lsp.service.js'
import { LspRequestStep, type Answered } from '../steps/lsp-request.step.js'
import { OpenDocumentStep } from '../steps/open-document.step.js'
import { ResolveTargetStep } from '../steps/resolve-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class DefinitionTool extends BaseTool<typeof positionShape> {
  readonly name = 'definition'
  readonly description = 'Go to the declaration of the symbol at a position, as path:line:character. line/character must point at the identifier (e.g. a type or method name where it is used); take them from document_symbol, workspace_symbol or the file itself. Use it to resolve what a name in the code refers to.'
  readonly schema = positionShape
  override readonly annotations = { readOnlyHint: true }
  private readonly pipeline: Pipeline<PositionInput, Answered<PositionInput, DefinitionResult>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new ResolveTargetStep<PositionInput>(service))
      .then(new StartServerStep<PositionInput>(service))
      .then(new OpenDocumentStep<PositionInput>(service))
      .then(
        new LspRequestStep<PositionInput, DefinitionResult>('Consultando textDocument/definition', (session, signal) =>
          service.definition(session, signal),
        ),
      )
  }

  protected async execute(input: PositionInput, ctx: ToolContext): Promise<string> {
    const { result } = await this.pipeline.run(input, ctx)
    return formatDefinition(result)
  }
}
