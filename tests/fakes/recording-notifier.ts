import type { Notifier } from '../../src/core/notifier.js'

export interface ProgressCall {
  current: number
  total: number
  message?: string
}

export class RecordingNotifier implements Notifier {
  readonly calls: ProgressCall[] = []

  async progress(current: number, total: number, message?: string): Promise<void> {
    this.calls.push({ current, total, message })
  }
}
