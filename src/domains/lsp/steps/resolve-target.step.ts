import type { Step } from '../../../core/pipeline.js'
import type { TargetInput } from '../schemas/target.schema.js'
import type { LspService, Session } from '../services/lsp.service.js'

export class ResolveTargetStep<I extends TargetInput> implements Step<I, Session<I>> {
  readonly label = 'Selecionando o csharp-ls do workspace'

  constructor(private readonly service: LspService) {}

  async run(input: I): Promise<Session<I>> {
    return this.service.open(input)
  }
}
