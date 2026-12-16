import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { ReferencesResult } from '../clients/lsp-protocol.js'
import { formatReferences } from '../output/lsp.output.js'
import { referencesShape, type ReferencesInput } from '../schemas/target.schema.js'
import type { LspService } from '../services/lsp.service.js'
import { LspRequestStep, type Answered } from '../steps/lsp-request.step.js'
import { OpenDocumentStep } from '../steps/open-document.step.js'
import { ResolveTargetStep } from '../steps/resolve-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class ReferencesTool extends BaseTool<typeof referencesShape> {
  readonly name = 'references'
  readonly description = 'Every usage of the symbol at a position across the whole solution, as path:line:character, declaration included unless includeDeclaration is false. line/character must point at the identifier. Use it for impact analysis before changing, renaming or removing a member.'
  readonly schema = referencesShape
  override readonly annotations = { readOnlyHint: true }
  private readonly pipeline: Pipeline<ReferencesInput, Answered<ReferencesInput, ReferencesResult>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new ResolveTargetStep<ReferencesInput>(service))
      .then(new StartServerStep<ReferencesInput>(service))
      .then(new OpenDocumentStep<ReferencesInput>(service))
      .then(
        new LspRequestStep<ReferencesInput, ReferencesResult>('Consultando textDocument/references', (session, signal) =>
          service.references(session, signal),
        ),
      )
  }

  protected async execute(input: ReferencesInput, ctx: ToolContext): Promise<string> {
    const { result } = await this.pipeline.run(input, ctx)
    return formatReferences(result)
  }
}
