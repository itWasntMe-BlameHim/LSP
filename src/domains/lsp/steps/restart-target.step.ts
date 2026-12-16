import type { Step } from '../../../core/pipeline.js'
import type { TargetInput } from '../schemas/target.schema.js'
import type { LspService, Session } from '../services/lsp.service.js'

export class RestartTargetStep<I extends TargetInput> implements Step<I, Session<I>> {
  readonly label = 'Encerrando o csharp-ls atual'

  constructor(private readonly service: LspService) {}

  async run(input: I): Promise<Session<I>> {
    return this.service.restart(input)
  }
}
