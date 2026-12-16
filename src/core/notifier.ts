import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import type { ServerNotification, ServerRequest } from '@modelcontextprotocol/sdk/types.js'

export interface Notifier {
  progress(current: number, total: number, message?: string): Promise<void>
}

export class McpNotifier implements Notifier {
  constructor(private readonly extra: RequestHandlerExtra<ServerRequest, ServerNotification>) {}

  async progress(current: number, total: number, message?: string): Promise<void> {
    const token = this.extra._meta?.progressToken
    if (token === undefined) return
    await this.extra.sendNotification({
      method: 'notifications/progress',
      params: { progressToken: token, progress: current, total, message },
    })
  }
}

export class NullNotifier implements Notifier {
  async progress(): Promise<void> {}
}
