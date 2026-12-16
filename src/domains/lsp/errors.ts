import { DomainError } from '../../core/errors.js'

export class LspNotRunningError extends DomainError {}

export class LspTimeoutError extends DomainError {
  constructor(method: string, timeoutMs: number) {
    super(`${method} timed out after ${timeoutMs}ms`)
  }
}

export class LspResponseError extends DomainError {}

export class MissingWorkspaceFolderError extends DomainError {
  constructor() {
    super('workspaceFolder is required.')
  }
}
