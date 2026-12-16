import type { Step } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { LspService, Session } from '../services/lsp.service.js'

export class StartServerStep<I> implements Step<Session<I>, Session<I>> {
  readonly label = 'Iniciando csharp-ls e carregando a solution'

  constructor(private readonly service: LspService) {}

  async run(session: Session<I>, ctx: ToolContext): Promise<Session<I>> {
    await this.service.waitUntilReady(session, ctx.signal)
    return session
  }
}
