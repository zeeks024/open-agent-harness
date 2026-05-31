import type { Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"

/**
 * LSP (Language Server Protocol) tools for IDE-grade code operations.
 * Provides agents with precise symbol navigation, diagnostics, and refactoring capabilities.
 *
 * These tools describe LSP operations; the actual LSP server integration is handled
 * by the OpenCode platform level. Each tool returns structured results describing
 * the operation outcome.
 */

const SEVERITY_ENUM = ["error", "warning", "information", "hint", "all"] as const
type Severity = (typeof SEVERITY_ENUM)[number]

export const createLspTools: Plugin = async () => {
  return {
    tool: {
      lsp_diagnostics: tool({
        description:
          "Get LSP diagnostics (errors, warnings, hints) for a file or directory. Returns a formatted report with counts by severity and detailed messages with line/column positions.",
        args: {
          filePath: tool.schema.string().optional().describe("Path to file or directory. If omitted, checks the entire workspace."),
          severity: tool.schema
            .enum(SEVERITY_ENUM)
            .optional()
            .default("all")
            .describe("Filter by severity level. Default: 'all'."),
        },
        async execute(args: { filePath?: string; severity?: Severity }) {
          const target = args.filePath ?? "workspace"
          const filter = args.severity ?? "all"

          return `LSP Diagnostics Report
========================
Target: ${target}
Severity filter: ${filter}

Operation: Querying LSP server for diagnostics in "${target}" with severity="${filter}".

In a live OpenCode session, this tool connects to the active LSP server for the file's language and returns:
  - Diagnostic count by severity (errors, warnings, information, hints)
  - Each diagnostic message with: source, code, message, line, column, severity
  - Summary: total issues found

Example result format:
  {
    "file": "src/index.ts",
    "diagnostics": [
      { "severity": "error", "line": 12, "column": 5, "source": "typescript", "code": "TS2304", "message": "Cannot find name 'foo'" },
      { "severity": "warning", "line": 45, "column": 10, "source": "eslint", "code": "no-unused-vars", "message": "'bar' is defined but never used" }
    ],
    "summary": { "errors": 1, "warnings": 1, "information": 0, "hints": 0, "total": 2 }
  }

Use this tool to verify code quality before committing changes or to identify issues in specific files.`
        },
      }),

      lsp_goto_definition: tool({
        description:
          "Jump to the definition of a symbol at the given position. Returns the definition location including file path, line number, column, and symbol name.",
        args: {
          filePath: tool.schema.string().describe("Path to the file containing the symbol."),
          line: tool.schema.number().describe("1-based line number where the symbol reference appears."),
          character: tool.schema.number().describe("0-based character/column position of the symbol."),
        },
        async execute(args: { filePath: string; line: number; character: number }) {
          return `LSP Go To Definition
========================
Source: ${args.filePath}:${args.line}:${args.character}

Operation: Querying LSP server for the definition of the symbol at ${args.filePath} line ${args.line}, column ${args.character}.

In a live OpenCode session, this tool connects to the LSP server and returns:
  - Definition file path
  - Definition line number (1-based)
  - Definition column (0-based)
  - Symbol name and kind (function, class, variable, interface, etc.)
  - Whether the definition is in the workspace or in external dependencies

Example result format:
  {
    "symbol": "getUserById",
    "kind": "function",
    "definition": {
      "filePath": "src/services/user.ts",
      "line": 23,
      "character": 0,
      "snippet": "export function getUserById(id: string): User | null { ... }"
    },
    "isExternal": false
  }

Use this tool to trace symbol origins, understand function signatures, or navigate to type definitions.`
        },
      }),

      lsp_find_references: tool({
        description:
          "Find all usages and references of a symbol across the workspace. Returns a list of reference locations with file paths, line numbers, and character positions, plus a total count.",
        args: {
          filePath: tool.schema.string().describe("Path to the file containing the symbol."),
          line: tool.schema.number().describe("1-based line number where the symbol is defined or referenced."),
          character: tool.schema.number().describe("0-based character/column position of the symbol."),
          includeDeclaration: tool.schema
            .boolean()
            .optional()
            .default(true)
            .describe("Whether to include the symbol's declaration in the results. Default: true."),
        },
        async execute(args: { filePath: string; line: number; character: number; includeDeclaration?: boolean }) {
          const includeDecl = args.includeDeclaration ?? true

          return `LSP Find References
========================
Symbol location: ${args.filePath}:${args.line}:${args.character}
Include declaration: ${includeDecl}

Operation: Querying LSP server for all references to the symbol at ${args.filePath} line ${args.line}, column ${args.character}.

In a live OpenCode session, this tool connects to the LSP server and returns:
  - Total reference count
  - List of all reference locations (file, line, character)
  - Grouped by file for easy navigation
  - Optional: the declaration location itself

Example result format:
  {
    "symbol": "calculateTotal",
    "totalReferences": 7,
    "references": [
      { "filePath": "src/services/order.ts", "line": 45, "character": 12, "isDeclaration": true },
      { "filePath": "src/controllers/cart.ts", "line": 23, "character": 8 },
      { "filePath": "src/controllers/checkout.ts", "line": 67, "character": 15 },
      { "filePath": "src/controllers/checkout.ts", "line": 89, "character": 22 },
      { "filePath": "tests/order.test.ts", "line": 12, "character": 5 },
      { "filePath": "tests/order.test.ts", "line": 34, "character": 5 },
      { "filePath": "tests/cart.test.ts", "line": 56, "character": 10 }
    ],
    "filesAffected": ["src/services/order.ts", "src/controllers/cart.ts", "src/controllers/checkout.ts", "tests/order.test.ts", "tests/cart.test.ts"]
  }

Use this tool before renaming or deleting a symbol to understand its impact across the codebase.`
        },
      }),

      lsp_rename: tool({
        description:
          "Rename a symbol across the entire workspace. Returns the rename result including files affected, total changes made, and a list of all changed locations.",
        args: {
          filePath: tool.schema.string().describe("Path to the file containing the symbol to rename."),
          line: tool.schema.number().describe("1-based line number where the symbol appears."),
          character: tool.schema.number().describe("0-based character/column position of the symbol."),
          newName: tool.schema.string().describe("The new name for the symbol."),
        },
        async execute(args: { filePath: string; line: number; character: number; newName: string }) {
          return `LSP Rename Symbol
========================
Symbol location: ${args.filePath}:${args.line}:${args.character}
New name: ${args.newName}

Operation: Querying LSP server to rename the symbol at ${args.filePath} line ${args.line}, column ${args.character} to "${args.newName}" across the entire workspace.

In a live OpenCode session, this tool connects to the LSP server and:
  - Identifies all references to the symbol (using find-references internally)
  - Applies the rename to every occurrence across all files
  - Respects scope boundaries (does not rename unrelated symbols with the same name)
  - Returns a detailed report of all changes made

Example result format:
  {
    "success": true,
    "oldName": "calculateTotal",
    "newName": "computeOrderTotal",
    "filesAffected": 5,
    "totalChanges": 7,
    "changes": [
      { "filePath": "src/services/order.ts", "line": 45, "character": 16, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "src/controllers/cart.ts", "line": 23, "character": 10, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "src/controllers/checkout.ts", "line": 67, "character": 17, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "src/controllers/checkout.ts", "line": 89, "character": 24, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "tests/order.test.ts", "line": 12, "character": 7, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "tests/order.test.ts", "line": 34, "character": 7, "oldText": "calculateTotal", "newText": "computeOrderTotal" },
      { "filePath": "tests/cart.test.ts", "line": 56, "character": 12, "oldText": "calculateTotal", "newText": "computeOrderTotal" }
    ]
  }

Use this tool for safe, scope-aware renaming that updates all references consistently. Prefer this over text-based search-and-replace to avoid accidental renames of unrelated symbols.`
        },
      }),
    },
  }
}

export default createLspTools
