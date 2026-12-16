import { describe, expect, it } from 'vitest'

import { Pipeline, type Step } from '../../src/core/pipeline.js'
import { ToolContext } from '../../src/core/tool-context.js'
import { RecordingNotifier } from '../fakes/recording-notifier.js'

function step<I, O>(label: string, run: (input: I) => O, trace: string[]): Step<I, O> {
  return {
    label,
    async run(input) {
      trace.push(label)
      return run(input)
    },
  }
}

describe('Pipeline', () => {
  it('runs the steps in order, feeding each output into the next step', async () => {
    const trace: string[] = []
    const pipeline = Pipeline.start(step('double', (n: number) => n * 2, trace))
      .then(step('stringify', (n: number) => `value=${n}`, trace))

    const result = await pipeline.run(21, new ToolContext(new RecordingNotifier(), new AbortController().signal))

    expect(result).toBe('value=42')
    expect(trace).toEqual(['double', 'stringify'])
  })

  it('reports progress before each step and once more at the end', async () => {
    const notifier = new RecordingNotifier()
    const pipeline = Pipeline.start(step('a', (n: number) => n, [])).then(step('b', (n: number) => n, []))

    await pipeline.run(1, new ToolContext(notifier, new AbortController().signal))

    expect(notifier.calls).toEqual([
      { current: 0, total: 2, message: 'a' },
      { current: 1, total: 2, message: 'b' },
      { current: 2, total: 2, message: 'Concluído' },
    ])
  })

  it('does not run any step when the signal is already aborted', async () => {
    const trace: string[] = []
    const controller = new AbortController()
    controller.abort(new Error('cancelled'))
    const pipeline = Pipeline.start(step('a', (n: number) => n, trace))

    await expect(pipeline.run(1, new ToolContext(new RecordingNotifier(), controller.signal))).rejects.toThrow('cancelled')
    expect(trace).toEqual([])
  })

  it('stops between steps when the signal is aborted mid-run', async () => {
    const trace: string[] = []
    const controller = new AbortController()
    const pipeline = Pipeline.start(
      step('a', (n: number) => {
        controller.abort(new Error('cancelled'))
        return n
      }, trace),
    ).then(step('b', (n: number) => n, trace))

    await expect(pipeline.run(1, new ToolContext(new RecordingNotifier(), controller.signal))).rejects.toThrow('cancelled')
    expect(trace).toEqual(['a'])
  })
})
