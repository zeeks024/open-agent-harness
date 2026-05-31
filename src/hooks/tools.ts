import type { Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"
import { readFileSync, writeFileSync } from "node:fs"
import { getSubagent, spawnSubagent, startSubagent, getActiveSubagents, getSessionSubagentSummary } from "../shared/subagents"
import { createBackgroundManager, BackgroundManager } from "../features/background-manager"
import {
  computeHash,
  parseEdits,
  applyEdits,
  annotateContent,
  HashlineMismatchError,
  formatHashline,
  type HashlineEdit,
} from "../hashline/core"

export function createOpenAgentTools(bgManager: BackgroundManager = createBackgroundManager()): Plugin {
  return async (_input) => ({
    tool: {
      ultrawork: tool({
        description: "Activate ultrawork mode - persistent execution that doesn't stop until the task is 100% complete",
        args: {
          goal: tool.schema.string(),
        },
        async execute(args: { goal: string }) {
          return `Ultrawork mode activated. Goal: ${args.goal}`
        },
      }),

      ralph: tool({
        description: "Activate Ralph Loop mode - self-referential persistent execution with continuous verification",
        args: {
          task: tool.schema.string(),
        },
        async execute(args: { task: string }) {
          return `Ralph Loop activated. Task: ${args.task}`
        },
      }),

      team_create: tool({
        description: "Create a parallel team member for multi-agent orchestration",
        args: {
          category: tool.schema.string(),
          goal: tool.schema.string(),
          scope: tool.schema.string(),
        },
        async execute(args: { category: string; goal: string; scope: string }) {
          return `Team member created: ${args.category} - ${args.goal}`
        },
      }),

      status: tool({
        description: "Get current orchestration status",
        args: {},
        async execute() {
          return "Open Agent Harness Status: Active"
        },
      }),

      hashline_edit: tool({
        description: "Edit specific lines using hash-anchored format: lineNum#hash|content. Validates content hashes before applying edits to prevent corruption.",
        args: {
          filePath: tool.schema.string(),
          edits: tool.schema.string(),
        },
        async execute(args: { filePath: string; edits: string }) {
          try {
            const content = readFileSync(args.filePath, "utf8")
            const parsed = parseEdits(args.edits)

            if (parsed.length === 0) {
              return "No valid edits found. Use format: lineNum#hash|content"
            }

            const result = applyEdits(content, parsed)
            writeFileSync(args.filePath, result.newContent, "utf8")

            const parts: string[] = []
            if (result.report.applied > 0) parts.push(`${result.report.applied} edits applied`)
            if (result.report.noop > 0) parts.push(`${result.report.noop} skipped (no change)`)
            if (result.report.deduped > 0) parts.push(`${result.report.deduped} duplicates removed`)

            return `Hashline edit applied to ${args.filePath}:\n${parts.join("\n") || "No changes"}`
          } catch (error: unknown) {
            if (error instanceof HashlineMismatchError) {
              const details = error.mismatches.map((m) => {
                const expected = `${m.ref.lineNumber}#${m.ref.hash}`
                const actual = m.suggestedRef ?? "line missing"
                return `  ${expected} → ${actual}`
              }).join("\n")
              return `Hashline validation failed - file content changed:\n${details}\n\nRe-read the file to get current hashes.`
            }
            const message = error instanceof Error ? error.message : String(error)
            return `Hashline edit failed: ${message}`
          }
        },
      }),

      subagent_spawn: tool({
        description: "Spawn a specialized subagent for delegated work",
        args: {
          agentName: tool.schema.string(),
          goal: tool.schema.string(),
        },
        async execute(args: { agentName: string; goal: string }) {
          const definition = getSubagent(args.agentName)
          if (!definition) {
            const available = Object.keys(getSubagent("nexus")?.delegateTargets ?? []).join(", ")
            return `Error: Unknown agent "${args.agentName}". Available targets: ${available}`
          }

          const sessionId = "default"
          const instance = spawnSubagent(sessionId, definition, args.goal)
          startSubagent(sessionId, instance.id)

          return `Subagent spawned:\n  ID: ${instance.id}\n  Name: ${definition.name}\n  Role: ${definition.role}\n  Category: ${definition.category}\n  Goal: ${args.goal}\n  Allowed tools: ${definition.allowedTools.join(", ")}\n  Max iterations: ${definition.maxIterations}`
        },
      }),

      subagent_status: tool({
        description: "Get status of all active subagents",
        args: {},
        async execute() {
          const sessionId = "default"
          const active = getActiveSubagents(sessionId)
          const summary = getSessionSubagentSummary(sessionId)

          if (active.length === 0 && summary.total === 0) {
            return "No subagents active."
          }

          let output = `Subagent Summary:\n  Total: ${summary.total}\n  Running: ${summary.running}\n  Completed: ${summary.completed}\n  Failed: ${summary.failed}\n  Cancelled: ${summary.cancelled}\n`

          if (active.length > 0) {
            output += "\nActive Subagents:\n"
            for (const agent of active) {
              output += `  [${agent.id}] ${agent.name} (${agent.status})\n    Goal: ${agent.goal}\n    Iterations: ${agent.iterations}\n`
            }
          }

          return output
        },
      }),

      background_create: tool({
        description: "Create a background task for async execution with provider-based concurrency control",
        args: {
          sessionId: tool.schema.string(),
          provider: tool.schema.string(),
          taskDescription: tool.schema.string(),
        },
        async execute(args: { sessionId: string; provider: string; taskDescription: string }) {
          const taskId = bgManager.create(args.sessionId, args.provider, async () => {
            return `Background task executed: ${args.taskDescription}`
          })
          bgManager.start(taskId)
          return `Background task created: ${taskId}\n  Session: ${args.sessionId}\n  Provider: ${args.provider}\n  Description: ${args.taskDescription}`
        },
      }),

      background_output: tool({
        description: "Get output and status of a background task",
        args: {
          taskId: tool.schema.string(),
        },
        async execute(args: { taskId: string }) {
          const status = bgManager.getStatus(args.taskId)
          if (!status) {
            return `Error: Background task "${args.taskId}" not found`
          }
          return `Background Task Status:\n  ID: ${args.taskId}\n  Status: ${status.status}\n  Output: ${JSON.stringify(status.output)}\n  Error: ${status.error ?? "none"}`
        },
      }),

      background_cancel: tool({
        description: "Cancel a running or pending background task",
        args: {
          taskId: tool.schema.string(),
        },
        async execute(args: { taskId: string }) {
          const cancelled = bgManager.cancel(args.taskId)
          if (!cancelled) {
            return `Error: Background task "${args.taskId}" not found or already completed`
          }
          return `Background task "${args.taskId}" cancelled`
        },
      }),

      background_status: tool({
        description: "Get status of all background tasks for a session",
        args: {
          sessionId: tool.schema.string().optional(),
        },
        async execute(args: { sessionId?: string }) {
          const sessionId = args.sessionId ?? "default"
          const tasks = bgManager.getSessionTasks(sessionId)
          if (tasks.length === 0) {
            return `No background tasks for session "${sessionId}"`
          }
          let output = `Background Tasks for "${sessionId}" (${tasks.length}):\n\n`
          for (const task of tasks) {
            output += `  [${task.id}] ${task.status}\n    Provider: ${task.provider}\n    Retries: ${task.retries}/${task.maxRetries}\n`
            if (task.startedAt) output += `    Started: ${new Date(task.startedAt).toISOString()}\n`
            if (task.completedAt) output += `    Completed: ${new Date(task.completedAt).toISOString()}\n`
            if (task.error) output += `    Error: ${task.error}\n`
            output += "\n"
          }
          return output.trim()
        },
      }),
    },
  });
}

export default createOpenAgentTools
