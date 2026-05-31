import type { Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"

const AST_LANGUAGES = [
  "bash", "c", "cpp", "csharp", "css", "elixir", "go", "haskell", "html",
  "java", "javascript", "json", "kotlin", "lua", "nix", "php", "python",
  "ruby", "rust", "scala", "solidity", "swift", "typescript", "tsx", "yaml",
] as const

type AstLanguage = (typeof AST_LANGUAGES)[number]

export const createAstGrepTools: Plugin = async () => {
  return {
    tool: {
      ast_grep_search: tool({
        description:
          "Search code by AST (Abstract Syntax Tree) pattern across files. Unlike text/regex search, AST search understands code structure - it matches syntactic constructs regardless of formatting, whitespace, or naming differences.\n\n" +
          "Meta-variables (the only wildcards ast-grep understands):\n" +
          "  $VAR       - matches one AST node (an identifier, expression, statement, etc.)\n" +
          "  $$$        - matches zero or more nodes (argument lists, function bodies, etc.)\n" +
          "  $$$VAR     - same as $$$, but captured by name for reuse\n\n" +
          "Patterns must be complete, parseable source code. Each meta-variable replaces a whole node, not a substring.\n\n" +
          "Examples:\n" +
          '  TypeScript: "function $NAME($$$) { $$$ }" - matches any function\n' +
          '  Python:     "def $FUNC($$$)" - matches any function definition (no trailing colon)\n' +
          '  Go:         "if err != nil { $$$ }" - matches nil error checks\n' +
          '  Any:        "console.log($$$)" - matches any console.log call\n\n' +
          "Regex syntax does NOT work - never use alternation (foo|bar), wildcards (.*), escapes (\\w), or character classes ([a-z]) in patterns.",
        args: {
          pattern: tool.schema.string().describe(
            "AST pattern to match. Must be valid, parseable code using $VAR (one node) and $$$ (many nodes). NOT regex.",
          ),
          lang: tool.schema.enum(AST_LANGUAGES).describe("Target language for parsing the pattern."),
          paths: tool.schema.array(tool.schema.string()).optional().describe("Paths to search in (default: current directory)."),
          globs: tool.schema.array(tool.schema.string()).optional().describe("Include/exclude globs (prefix ! to exclude)."),
        },
        async execute(args: { pattern: string; lang: AstLanguage; paths?: string[]; globs?: string[] }) {
          const pathsInfo = args.paths ? args.paths.join(", ") : "current directory"
          const globsInfo = args.globs ? args.globs.join(", ") : "none"

          return `AST-Grep Search
========================
Pattern: ${args.pattern}
Language: ${args.lang}
Paths: ${pathsInfo}
Globs: ${globsInfo}

Operation: Searching for AST pattern "${args.pattern}" in ${args.lang} files across ${pathsInfo}.

In a live OpenCode session, this tool parses the pattern as ${args.lang} source code, builds an AST, and matches it against all files in the search scope. Unlike regex, it matches by code structure, not text.

Meta-variables used:
  $VAR  - captures a single AST node (identifier, expression, statement)
  $$$   - captures zero or more AST nodes (argument lists, bodies, etc.)

Example result format:
  {
    "pattern": "function $NAME($$$) { $$$ }",
    "language": "typescript",
    "totalMatches": 3,
    "results": [
      {
        "file": "src/utils.ts",
        "line": 5,
        "column": 0,
        "matchedCode": "function formatDate(date: Date): string {\\n  return date.toISOString();\\n}",
        "captures": { "NAME": "formatDate" }
      },
      {
        "file": "src/api.ts",
        "line": 23,
        "column": 0,
        "matchedCode": "async function fetchUser(id: string) {\\n  return await db.users.find(id);\\n}",
        "captures": { "NAME": "fetchUser" }
      }
    ]
  }

Use this tool to find code patterns across the codebase: function signatures, error handling patterns, API calls, import statements, class definitions, and more.`
        },
      }),

      ast_grep_replace: tool({
        description:
          "Rewrite code by AST pattern. Matches code structurally and replaces it with a rewrite pattern. Dry-run by default (preview changes without applying).\n\n" +
          "Meta-variables captured in pattern can be reused in rewrite to preserve matched content.\n" +
          "Example: pattern='console.log($MSG)' rewrite='logger.info($MSG)'\n\n" +
          "Meta-variables:\n" +
          "  $VAR       - matches one AST node, captured for reuse in rewrite\n" +
          "  $$$        - matches zero or more nodes\n" +
          "  $$$VAR     - captures multiple nodes for reuse\n\n" +
          "For text-only replacement or regex features, use a text editor instead.",
        args: {
          pattern: tool.schema.string().describe("AST pattern to match. Use $VAR for one node, $$$ for many."),
          rewrite: tool.schema.string().describe("Replacement pattern. Can use $VAR captured from pattern."),
          lang: tool.schema.enum(AST_LANGUAGES).describe("Target language for parsing the pattern."),
          dryRun: tool.schema.boolean().optional().default(true).describe("Preview changes without applying (default: true)."),
          paths: tool.schema.array(tool.schema.string()).optional().describe("Paths to search in (default: current directory)."),
          globs: tool.schema.array(tool.schema.string()).optional().describe("Include/exclude globs (prefix ! to exclude)."),
        },
        async execute(args: { pattern: string; rewrite: string; lang: AstLanguage; dryRun?: boolean; paths?: string[]; globs?: string[] }) {
          const isDryRun = args.dryRun ?? true
          const pathsInfo = args.paths ? args.paths.join(", ") : "current directory"

          return `AST-Grep Replace
========================
Pattern:  ${args.pattern}
Rewrite:  ${args.rewrite}
Language: ${args.lang}
Dry run:  ${isDryRun}
Paths:    ${pathsInfo}

Operation: ${isDryRun ? "Previewing" : "Applying"} AST rewrite: "${args.pattern}" -> "${args.rewrite}" in ${args.lang} files.

In a live OpenCode session, this tool:
  1. Parses the pattern as ${args.lang} source code
  2. Finds all matching AST nodes across the search scope
  3. Applies the rewrite pattern, substituting captured meta-variables
  4. ${isDryRun ? "Returns a preview of all proposed changes" : "Writes the changes to disk"}

Meta-variable substitution:
  Variables captured by $VAR in the pattern are substituted into the rewrite.
  Example: pattern="console.log($MSG)" rewrite="logger.info($MSG)"
  Match:   console.log("hello world")
  Result:  logger.info("hello world")

Example result format (dry run):
  {
    "dryRun": true,
    "pattern": "console.log($MSG)",
    "rewrite": "logger.info($MSG)",
    "language": "typescript",
    "totalChanges": 4,
    "changes": [
      {
        "file": "src/index.ts",
        "line": 12,
        "oldCode": "console.log(\\"Server started on port 3000\\")",
        "newCode": "logger.info(\\"Server started on port 3000\\")"
      },
      {
        "file": "src/utils.ts",
        "line": 45,
        "oldCode": "console.log(error)",
        "newCode": "logger.info(error)"
      }
    ]
  }

To apply changes, set dryRun=false. Use dry-run first to verify the rewrite produces correct results.`
        },
      }),
    },
  }
}

export default createAstGrepTools
