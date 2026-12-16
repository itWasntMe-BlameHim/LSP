import type { Step } from '../../../core/pipeline.js'
import type { LspService, Session } from '../services/lsp.service.js'

export class OpenDocumentStep<I extends { file: string }> implements Step<Session<I>, Session<I>> {
  readonly label = 'Abrindo o arquivo no csharp-ls'

  constructor(private readonly service: LspService) {}

  async run(session: Session<I>): Promise<Session<I>> {
    await this.service.openDocument(session)
    return session
  }
}
