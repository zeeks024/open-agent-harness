import type { Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"
import { TmuxSessionManager } from "../features/tmux-manager"

export function createInteractiveBashTool(manager: TmuxSessionManager): Plugin {
  return async () => ({
    tool: {
      interactive_bash: tool({
        description:
          "Manage interactive terminal sessions via tmux. Supports creating REPL sessions (python, node, bash), sending input, capturing output, and listing/kill sessions.",
        args: {
          action: tool.schema.enum(["create", "send", "output", "kill", "list"]),
          sessionId: tool.schema.string().optional(),
          command: tool.schema.string().optional(),
          input: tool.schema.string().optional(),
          lines: tool.schema.number().optional(),
          name: tool.schema.string().optional(),
        },
        async execute(args: {
          action: "create" | "send" | "output" | "kill" | "list"
          sessionId?: string
          command?: string
          input?: string
          lines?: number
          name?: string
        }) {
          const { action } = args

          switch (action) {
            case "create": {
              const sessionId = args.sessionId ?? "default"
              const isRepl = !!args.command
              const result = await manager.createSession(sessionId, {
                name: args.name,
                isRepl,
                command: args.command,
              })

              if ("error" in result) {
                return `Error: ${result.error}`
              }

              return (
                `Interactive session created:\n` +
                `  Session ID: ${result.sessionId}\n` +
                `  Tmux Name: ${result.tmuxSessionName}\n` +
                `  Pane ID: ${result.paneId}\n` +
                `  REPL: ${isRepl ? args.command : "none"}`
              )
            }

            case "send": {
              if (!args.sessionId) {
                return "Error: sessionId is required for send action"
              }
              if (!args.input) {
                return "Error: input is required for send action"
              }

              const result = await manager.sendInput(args.sessionId, args.input)

              if (!result.success) {
                return `Error: ${result.error}`
              }

              return `Input sent to session "${args.sessionId}"`
            }

            case "output": {
              if (!args.sessionId) {
                return "Error: sessionId is required for output action"
              }

              const lines = args.lines ?? 50
              const result = await manager.captureOutput(args.sessionId, lines)

              if ("error" in result) {
                return `Error: ${result.error}`
              }

              return (
                `Output from session "${args.sessionId}" (${result.lines} lines):\n\n` +
                result.output
              )
            }

            case "kill": {
              if (!args.sessionId) {
                return "Error: sessionId is required for kill action"
              }

              const result = await manager.killSession(args.sessionId)

              if (!result.success) {
                return `Error: ${result.error}`
              }

              return `Session "${args.sessionId}" killed`
            }

            case "list": {
              const sessions = manager.listSessions()

              if (sessions.length === 0) {
                return "No active sessions."
              }

              let output = `Active Sessions (${sessions.length}):\n\n`
              for (const s of sessions) {
                output += `  [${s.tmuxSessionName}] ${s.name}\n`
                output += `    Status: ${s.status}\n`
                output += `    REPL: ${s.isRepl ? s.command : "no"}\n`
                output += `    Created: ${new Date(s.createdAt).toISOString()}\n`
                output += `    Last Activity: ${new Date(s.lastActivity).toISOString()}\n\n`
              }

              return output.trim()
            }

            default: {
              return `Error: Unknown action "${action}"`
            }
          }
        },
      }),
    },
  })
}

export default createInteractiveBashTool
