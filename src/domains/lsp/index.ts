import type { AnyTool } from '../../core/base-tool.js'
import type { LspService } from './services/lsp.service.js'
import { DefinitionTool } from './tools/definition.tool.js'
import { DocumentSymbolTool } from './tools/document-symbol.tool.js'
import { HoverTool } from './tools/hover.tool.js'
import { ReferencesTool } from './tools/references.tool.js'
import { RestartTool } from './tools/restart.tool.js'
import { StatusTool } from './tools/status.tool.js'
import { WorkspaceSymbolTool } from './tools/workspace-symbol.tool.js'

export { LSP_INSTRUCTIONS } from './instructions.js'

export interface LspDeps {
  service: LspService
}

export function createLspTools({ service }: LspDeps): AnyTool[] {
  return [
    new DocumentSymbolTool(service),
    new WorkspaceSymbolTool(service),
    new DefinitionTool(service),
    new ReferencesTool(service),
    new HoverTool(service),
    new StatusTool(service),
    new RestartTool(service),
  ]
}
