export interface LspPosition {
  line: number
  character: number
}

export interface LspRange {
  start: LspPosition
  end: LspPosition
}

export interface LspLocation {
  uri: string
  range: LspRange
}

export interface LspLocationLink {
  targetUri: string
  targetRange: LspRange
  targetSelectionRange: LspRange
}

export interface LspDocumentSymbol {
  name: string
  kind: number
  detail?: string
  range: LspRange
  selectionRange: LspRange
  children?: LspDocumentSymbol[]
}

export interface LspSymbolInformation {
  name: string
  kind: number
  location: LspLocation
}

export interface LspMarkupContent {
  kind: string
  value: string
}

export type LspMarkedString = string | { language: string; value: string }

export interface LspHover {
  contents: LspMarkupContent | LspMarkedString | LspMarkedString[]
}

export type DocumentSymbolResult = LspDocumentSymbol[] | LspSymbolInformation[] | null
export type WorkspaceSymbolResult = LspSymbolInformation[] | null
export type DefinitionResult = LspLocation | LspLocation[] | LspLocationLink[] | null
export type ReferencesResult = LspLocation[] | null
export type HoverResult = LspHover | null
