import type { Notifier } from './notifier.js'

export class ToolContext {
  constructor(
    readonly notifier: Notifier,
    readonly signal: AbortSignal,
  ) {}
}
