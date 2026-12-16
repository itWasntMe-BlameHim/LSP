import type { Step } from '../../../core/pipeline.js'
import type { ToolContext } from '../../../core/tool-context.js'
import type { Session } from '../services/lsp.service.js'

export type Answered<I, R> = Session<I> & { result: R }

export type Query<I, R> = (session: Session<I>, signal: AbortSignal) => Promise<R>

export class LspRequestStep<I, R> implements Step<Session<I>, Answered<I, R>> {
  constructor(
    readonly label: string,
    private readonly query: Query<I, R>,
  ) {}

  async run(session: Session<I>, ctx: ToolContext): Promise<Answered<I, R>> {
    return { ...session, result: await this.query(session, ctx.signal) }
  }
}
