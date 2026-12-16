import { BaseTool } from '../../../core/base-tool.js'
import { Pipeline } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { DocumentSymbolResult } from '../clients/lsp-protocol.js'
import { formatDocumentSymbols } from '../output/lsp.output.js'
import { documentSymbolShape, type DocumentSymbolInput } from '../schemas/target.schema.js'
import type { LspService } from '../services/lsp.service.js'
import { LspRequestStep, type Answered } from '../steps/lsp-request.step.js'
import { OpenDocumentStep } from '../steps/open-document.step.js'
import { ResolveTargetStep } from '../steps/resolve-target.step.js'
import { StartServerStep } from '../steps/start-server.step.js'

export class DocumentSymbolTool extends BaseTool<typeof documentSymbolShape> {
  readonly name = 'document_symbol'
  readonly description = "Outline of one C# file: every declared symbol (namespaces, types, members) as a tree with 1-based line numbers. Use it to understand a file's structure, or to find a member's line before calling definition, references or hover. workspaceFolder (and solution) choose which project answers."
  readonly schema = documentSymbolShape
  override readonly annotations = { readOnlyHint: true }
  private readonly pipeline: Pipeline<DocumentSymbolInput, Answered<DocumentSymbolInput, DocumentSymbolResult>>

  constructor(service: LspService) {
    super()
    this.pipeline = Pipeline.start(new ResolveTargetStep<DocumentSymbolInput>(service))
      .then(new StartServerStep<DocumentSymbolInput>(service))
      .then(new OpenDocumentStep<DocumentSymbolInput>(service))
      .then(
        new LspRequestStep<DocumentSymbolInput, DocumentSymbolResult>('Consultando textDocument/documentSymbol', (session, signal) =>
          service.documentSymbols(session, signal),
        ),
      )
  }

  protected async execute(input: DocumentSymbolInput, ctx: ToolContext): Promise<string> {
    const session = await this.pipeline.run(input, ctx)
    return formatDocumentSymbols(session.input.file, session.result)
  }
}
