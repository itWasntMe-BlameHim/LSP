import type { ToolContext } from './tool-context.js'

export interface Step<I, O> {
  readonly label: string
  run(input: I, ctx: ToolContext): Promise<O>
}

export class Pipeline<I, O> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- os tipos são garantidos por then(); o any não vaza da classe
  private constructor(private readonly steps: Step<any, any>[]) {}

  static start<I, O>(step: Step<I, O>): Pipeline<I, O> {
    return new Pipeline([step])
  }

  then<N>(step: Step<O, N>): Pipeline<I, N> {
    return new Pipeline([...this.steps, step])
  }

  async run(input: I, ctx: ToolContext): Promise<O> {
    let acc: unknown = input
    for (const [i, step] of this.steps.entries()) {
      ctx.signal.throwIfAborted()
      await ctx.notifier.progress(i, this.steps.length, step.label)
      acc = await step.run(acc, ctx)
    }
    await ctx.notifier.progress(this.steps.length, this.steps.length, 'Concluído')
    return acc as O
  }
}
