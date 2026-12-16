import { z } from 'zod'

export const targetShape = {
  workspaceFolder: z
    .string()
    .describe('Absolute path to the repository root the language server is rooted at, e.g. C:\\repos\\MyApp. Becomes the server rootUri and its working directory.'),
  solution: z
    .string()
    .optional()
    .describe('Absolute path to the .sln to load, e.g. C:\\repos\\MyApp\\MyApp.sln. Omit to let csharp-ls discover one under workspaceFolder. Each (workspaceFolder, solution) pair gets its own server process.'),
}

export const fileShape = {
  file: z.string().describe('Absolute path to the .cs file.'),
}

export const positionShape = {
  ...targetShape,
  ...fileShape,
  line: z.number().int().min(1).describe('Line number, 1-based as shown in editors.'),
  character: z.number().int().min(1).describe('Column, 1-based as shown in editors.'),
}

export const documentSymbolShape = { ...targetShape, ...fileShape }

export const workspaceSymbolShape = {
  ...targetShape,
  query: z.string().describe('Symbol name or partial name. Do not send an empty query: it matches every symbol in the project.'),
}

export const referencesShape = {
  ...positionShape,
  includeDeclaration: z.boolean().optional().describe('Include the declaration itself. Default true.'),
}

export type TargetInput = z.infer<z.ZodObject<typeof targetShape>>
export type DocumentSymbolInput = z.infer<z.ZodObject<typeof documentSymbolShape>>
export type WorkspaceSymbolInput = z.infer<z.ZodObject<typeof workspaceSymbolShape>>
export type PositionInput = z.infer<z.ZodObject<typeof positionShape>>
export type ReferencesInput = z.infer<z.ZodObject<typeof referencesShape>>
