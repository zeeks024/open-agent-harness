import type { Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"
import {
  getSessionState,
  setMode,
  startGoal,
  clearGoal,
  recordToolExecution,
  addPendingVerification,
  clearPendingVerification,
  updateTodos,
  addError,
  incrementIdle,
  resetIdle,
  markVerified,
  setLoopPhase,
} from "./shared/state"
import {
  canDelegate,
  getSubagent,
  getDelegationChain,
  spawnSubagent,
  startSubagent,
  completeSubagent,
  failSubagent,
  getActiveSubagents,
  getSessionSubagentSummary,
  incrementSubagentIteration,
} from "./shared/subagents"
import {
  verifyGoal,
  decideLoopAction,
  buildContinuationMessage,
} from "./shared/loop"
import { createChatParamsHook } from "./hooks/chat-params"
import { createContextInjectorHook } from "./hooks/context-injector"
import { createSessionRecoveryHook } from "./hooks/session-recovery"
import { createOpenAgentTools } from "./hooks/tools"
import { createLspTools } from "./tools/lsp"
import { createAstGrepTools } from "./tools/ast-grep"
import { createInteractiveBashTool } from "./tools/interactive-bash"
import { createBackgroundManager, createTmuxSessionManager, createTeamMode, createSkillMcpManager } from "./features"
import { createCompactionHook } from "./hooks/compaction"
import { loadPluginConfig, mergeConfigs, resolveAgentConfig, isHookEnabled, getConcurrencyLimit } from "./config"
import { recordFailure, resetFailures, getNextModel, isExhausted, getFailedModels, makeRetryDecision, recordSuccess, getBackoffInfo } from "./shared/fallback-runtime"

const DESTRUCTIVE_PATTERNS = [
  { pattern: /rm\s+(-rf?|--recursive)\s+\/\s*$/, severity: "block", message: "Blocked: rm -rf / detected" },
  { pattern: /rm\s+(-rf?|--recursive)\s+\/\*\s*$/, severity: "block", message: "Blocked: rm -rf /* detected" },
  { pattern: /dd\s+if=\/dev\/zero/, severity: "block", message: "Blocked: disk zeroing detected" },
  { pattern: /mkfs/, severity: "block", message: "Blocked: filesystem formatting detected" },
  { pattern: />\s*\/etc\/shadow/, severity: "block", message: "Blocked: shadow file overwrite detected" },
  { pattern: /chmod\s+777\s+\/\s*$/, severity: "warn", message: "Warning: chmod 777 / detected" },
  { pattern: /sudo\s+rm\s+(-rf?|--recursive)/, severity: "warn", message: "Warning: sudo rm -rf detected" },
]

const PROTECTED_PATHS = [
  { pattern: /\.env$/, allowExample: true },
  { pattern: /\.env\.\w+$/, allowExample: false },
  { pattern: /node_modules\/\.env$/, allowExample: false },
  { pattern: /\.ssh\/id_rsa/, allowExample: false },
  { pattern: /\.aws\/credentials/, allowExample: false },
  { pattern: /secrets\.(json|yaml|yml|toml)$/, allowExample: false },
]

const SLOP_PATTERNS = [
  /I hope this helps!/i,
  /Let me know if you need anything else/i,
  /Happy coding!/i,
  /Feel free to reach out/i,
  /In conclusion,/i,
  /As an? AI/i,
  /I'm here to help/i,
  /Please note that/i,
  /It's important to note/i,
  /Keep in mind that/i,
]

export const OpenAgentHarness: Plugin = async (ctx) => {
  const { project, client, directory } = ctx

  await client.app.log({
    body: {
      service: "open-agent-harness",
      level: "info",
      message: "Open Agent Harness initialized",
      extra: { directory, project: (project as any)?.name ?? "unnamed" },
    },
  })

  const sessionRecoveryHook = createSessionRecoveryHook(ctx)
  const contextInjectorHook = createContextInjectorHook(ctx)

  const bgManager = createBackgroundManager()
  const tmuxManager = createTmuxSessionManager()
  const teamMode = createTeamMode()
  const mcpManager = createSkillMcpManager()

  const coreTools = await createOpenAgentTools(bgManager)(ctx)
  const lspTools = await createLspTools(ctx)
  const astGrepTools = await createAstGrepTools(ctx)
  const interactiveBashTools = await createInteractiveBashTool(tmuxManager)(ctx)

  const mergedTools = {
    ...coreTools.tool,
    ...lspTools.tool,
    ...astGrepTools.tool,
    ...interactiveBashTools.tool,
    team_create: tool({
      description: "Create a parallel team for multi-agent orchestration with shared task list",
      args: {
        name: tool.schema.string(),
        memberCount: tool.schema.number(),
        category: tool.schema.string(),
        tasks: tool.schema.array(tool.schema.string()),
      },
      async execute(args: { name: string; memberCount: number; category: string; tasks: string[] }) {
        const sessionId = "default"
        const teamId = teamMode.createTeam(sessionId, args.name, args.memberCount, args.category)
        const taskIds = teamMode.addTasks(teamId, args.tasks)
        return `Team "${args.name}" created: ${teamId}\n  Members: ${args.memberCount}\n  Category: ${args.category}\n  Tasks: ${taskIds.length}\n  Phase: plan`
      },
    }),
    team_status: tool({
      description: "Get status of a team including task progress and member states",
      args: {
        teamId: tool.schema.string(),
      },
      async execute(args: { teamId: string }) {
        const team = teamMode.getTeamStatus(args.teamId)
        if (!team) return `Error: Team "${args.teamId}" not found`
        const progress = teamMode.getTaskProgress(args.teamId)!
        return `Team: ${team.name}\n  Phase: ${team.phase}\n  Members: ${team.members.length}\n  Tasks: ${progress.total} total, ${progress.completed} done, ${progress.inProgress} active, ${progress.pending} pending, ${progress.failed} failed`
      },
    }),
    team_assign: tool({
      description: "Assign next pending task to an idle team member",
      args: {
        memberId: tool.schema.string(),
      },
      async execute(args: { memberId: string }) {
        const task = teamMode.assignNextTask(args.memberId)
        if (!task) return `No pending tasks for member "${args.memberId}"`
        return `Task assigned to ${args.memberId}: ${task.content}`
      },
    }),
    team_complete: tool({
      description: "Mark a team member's current task as completed",
      args: {
        memberId: tool.schema.string(),
        result: tool.schema.string(),
      },
      async execute(args: { memberId: string; result: string }) {
        const ok = teamMode.completeTask(args.memberId, args.result)
        if (!ok) return `Error: Could not complete task for "${args.memberId}"`
        return `Task completed by ${args.memberId}`
      },
    }),
    team_advance: tool({
      description: "Advance team to next phase (exec->verify->fix->done)",
      args: {
        teamId: tool.schema.string(),
      },
      async execute(args: { teamId: string }) {
        const result = teamMode.advancePhase(args.teamId)
        return `Phase advance: ${result.success ? "OK" : "Failed"} - Phase: ${result.phase} - ${result.reason ?? ""}`
      },
    }),
    mcp_acquire: tool({
      description: "Acquire an MCP instance for a skill. Starts the MCP if not running, or reuses existing instance.",
      args: {
        mcpId: tool.schema.string(),
        skill: tool.schema.string(),
      },
      async execute(args: { mcpId: string; skill: string }) {
        try {
          const instance = await mcpManager.acquire(args.mcpId, args.skill)
          return `MCP acquired: ${args.mcpId}\n  State: ${instance.state}\n  Ref count: ${instance.refCount}\n  PID: ${instance.pid ?? "N/A"}`
        } catch (err) {
          return `Error: ${err instanceof Error ? err.message : String(err)}`
        }
      },
    }),
    mcp_release: tool({
      description: "Release an MCP instance when no longer needed by a skill.",
      args: {
        mcpId: tool.schema.string(),
      },
      async execute(args: { mcpId: string }) {
        mcpManager.release(args.mcpId)
        const instance = mcpManager.getInstance(args.mcpId)
        return `MCP released: ${args.mcpId}\n  State: ${instance?.state ?? "unknown"}\n  Ref count: ${instance?.refCount ?? 0}`
      },
    }),
    mcp_status: tool({
      description: "Get status of all registered MCPs and their active instances.",
      args: {},
      async execute() {
        const status = mcpManager.getStatus()
        const lines = [
          `MCP Status:`,
          `  Registered: ${status.registered}`,
          `  Active: ${status.active}`,
          `  Errors: ${status.errors}`,
        ]
        for (const inst of status.instances) {
          lines.push(`  - ${inst.id}: ${inst.state} (refs: ${inst.refCount}, skill: ${inst.skill})`)
        }
        return lines.join("\n")
      },
    }),
    mcp_register: tool({
      description: "Register a new skill-embedded MCP with lifecycle management.",
      args: {
        id: tool.schema.string(),
        name: tool.schema.string(),
        transport: tool.schema.string(),
        command: tool.schema.optional(tool.schema.string()),
        baseUrl: tool.schema.optional(tool.schema.string()),
        skills: tool.schema.array(tool.schema.string()),
      },
      async execute(args: { id: string; name: string; transport: string; command?: string; baseUrl?: string; skills: string[] }) {
        mcpManager.register({
          id: args.id,
          name: args.name,
          transport: args.transport as "stdio" | "http" | "sse",
          command: args.command,
          baseUrl: args.baseUrl,
          skills: args.skills,
        })
        return `MCP registered: ${args.id}\n  Transport: ${args.transport}\n  Skills: ${args.skills.join(", ")}`
      },
    }),
  }

  return {
    tool: mergedTools,
    "session.idle": async (input: { sessionId: string }) => {
      const state = getSessionState(input.sessionId)

      if (state.mode === "normal" || !state.currentGoal) {
        return
      }

      const idleCount = incrementIdle(input.sessionId)
      const mode = state.mode

      if (mode === "ultrawork" || mode === "ralph") {
        setLoopPhase(input.sessionId, "idle")

        if (idleCount <= 2) {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "info",
              message: `${mode}: idle ${idleCount}/3, allowing self-correction`,
              extra: { sessionId: input.sessionId, idleCount, goal: state.currentGoal.goal },
            },
          })
          return
        }

        if (idleCount === 3) {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: `${mode}: 3 idles, running verification`,
              extra: { sessionId: input.sessionId, goal: state.currentGoal.goal },
            },
          })

          const verification = verifyGoal(input.sessionId)
          const decision = decideLoopAction(input.sessionId, verification)

          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: decision.action === "done" ? "info" : decision.action === "abort" ? "error" : "warn",
              message: `${mode} loop decision: ${decision.action}`,
              extra: {
                sessionId: input.sessionId,
                action: decision.action,
                reason: decision.reason,
                verificationPassed: verification.passed,
                correctionAttempts: state.currentGoal.correctionAttempts,
                maxCorrections: state.currentGoal.maxCorrections,
              },
            },
          })

          if (decision.action === "done") {
            markVerified(input.sessionId)
            return
          }

          if (decision.action === "abort") {
            addError(input.sessionId, decision.reason)
            clearGoal(input.sessionId)
            return
          }

          if (decision.action === "continue" && decision.message) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "info",
                message: `${mode}: injecting correction prompt (attempt ${state.currentGoal.correctionAttempts}/${state.currentGoal.maxCorrections})`,
                extra: { sessionId: input.sessionId },
              },
            })
          }
        }

        if (idleCount === 4) {
          const verification = verifyGoal(input.sessionId)
          const continuationMsg = buildContinuationMessage(input.sessionId, verification, idleCount)

          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: `${mode}: idle 4, final correction attempt`,
              extra: { sessionId: input.sessionId, goal: state.currentGoal.goal },
            },
          })

          if (continuationMsg) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "info",
                message: "Continuation message ready for injection",
                extra: { sessionId: input.sessionId, messageLength: continuationMsg.length },
              },
            })
          }
        }

        if (idleCount >= 5) {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "error",
              message: `${mode}: ${idleCount} idles, aborting loop`,
              extra: { sessionId: input.sessionId, goal: state.currentGoal.goal, iterations: state.currentGoal.iterations },
            },
          })
          addError(input.sessionId, `Loop aborted: ${idleCount} consecutive idles`)
          clearGoal(input.sessionId)
        }
      }
    },

    "session.updated": async () => {},

    "chat.params": async (input: any, output: any) => {
      const hook = createChatParamsHook()
      await hook(input, output)

      const sessionId = input.sessionId ?? "default"
      const state = getSessionState(sessionId)
      if (state.mode === "normal") return

      const agent = (input as any).agent ?? "sisyphus"
      const currentModel = output.model ?? null
      const failedModels = getFailedModels(sessionId, agent)

      if (failedModels.length > 0 && currentModel && failedModels.includes(currentModel)) {
        const nextModel = getNextModel(sessionId, agent)
        if (nextModel) {
          output.model = nextModel
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: `Switching model due to previous failures: ${currentModel} -> ${nextModel}`,
              extra: { sessionId, agent, failedModels, suggestedModel: nextModel },
            },
          })
        }
      }

      const backoff = getBackoffInfo(sessionId, agent)
      if (backoff.shouldWait) {
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: `Backoff active, waiting ${backoff.waitMs}ms`,
            extra: { sessionId, agent, waitMs: backoff.waitMs, reason: backoff.reason },
          },
        })
      }
    },

    "chat.message": async (input: any, output: any) => {
      await contextInjectorHook(input, output)
    },

    "tool.execute.before": async (input, output) => {
      const sessionId = (input as any).sessionId ?? "default"
      const state = getSessionState(sessionId)
      const toolName = input.tool
      const args = (output as any).args ?? {}

      if (toolName === "bash") {
        const cmd = args.command ?? ""

        for (const rule of DESTRUCTIVE_PATTERNS) {
          if (rule.pattern.test(cmd)) {
            if (rule.severity === "block") {
              addError(sessionId, rule.message)
              throw new Error(`open-agent-harness: ${rule.message}`)
            }

            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: rule.message,
                extra: { command: cmd.slice(0, 100), sessionId },
              },
            })
          }
        }

        if (state.mode === "ultrawork" || state.mode === "ralph") {
          if (cmd.includes("git push") || cmd.includes("git commit")) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: "Blocked git operation in persistent mode",
                extra: { command: cmd.slice(0, 100), mode: state.mode },
              },
            })
            throw new Error("open-agent-harness: git operations blocked in ultrawork/ralph mode")
          }
        }
      }

      if (toolName === "read" || toolName === "write" || toolName === "edit") {
        const filePath = args.filePath ?? args.path ?? ""

        for (const rule of PROTECTED_PATHS) {
          if (rule.pattern.test(filePath)) {
            if (rule.allowExample && filePath.includes(".env.example")) {
              continue
            }

            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: `Blocked access to protected file: ${filePath}`,
                extra: { filePath, tool: toolName },
              },
            })

            if (toolName === "write" || toolName === "edit") {
              throw new Error(`open-agent-harness: Cannot modify protected file: ${filePath}`)
            }
          }
        }
      }

      if (toolName === "bash" && state.mode !== "normal") {
        const cmd = args.command ?? ""
        if (cmd.includes("rm -rf") && !cmd.includes("node_modules") && !cmd.includes(".next") && !cmd.includes("dist")) {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: "Suspicious rm -rf in persistent mode",
              extra: { command: cmd.slice(0, 100), mode: state.mode },
            },
          })
        }
      }

      if (toolName === "subagent_spawn") {
        const agentName = args.agentName ?? ""
        const currentAgent = "nexus"

        if (!canDelegate(currentAgent, agentName)) {
          const targets = getDelegationChain(currentAgent).join(", ")
          throw new Error(`open-agent-harness: Cannot delegate to "${agentName}". Valid targets: ${targets}`)
        }

        const definition = getSubagent(agentName)
        if (definition) {
          const activeCount = getActiveSubagents(sessionId).length
          if (activeCount >= 5) {
            throw new Error(`open-agent-harness: Maximum concurrent subagents reached (5). Wait for existing subagents to complete.`)
          }
        }
      }
    },

    "tool.execute.after": async (input, output) => {
      const sessionId = (input as any).sessionId ?? "default"
      const state = getSessionState(sessionId)
      const toolName = input.tool
      const args = (output as any).args ?? {}
      const success = !(output as any).error
      const duration = (output as any).duration ?? 0

      recordToolExecution(sessionId, toolName, args, success, duration)

      if (toolName === "write" || toolName === "edit" || toolName === "hashline_edit") {
        const filePath = args.filePath ?? args.path ?? ""
        if (filePath && !filePath.includes("node_modules")) {
          addPendingVerification(sessionId, filePath)
        }
      }

      if (!success && state.mode !== "normal") {
        const errorMsg = (output as any).error ?? "unknown error"
        addError(sessionId, `${toolName} failed: ${errorMsg}`)

        if (state.mode === "ultrawork" || state.mode === "ralph") {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: `Tool failure in ${state.mode} mode`,
              extra: { tool: toolName, error: errorMsg, mode: state.mode },
            },
          })
        }
      }

      if (toolName === "ultrawork" && success) {
        const goal = args.goal ?? ""
        startGoal(sessionId, goal, "ultrawork")
        resetIdle(sessionId)
        resetFailures(sessionId, "sisyphus")

        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Ultrawork mode activated",
            extra: { sessionId, goal },
          },
        })
      }

      if (toolName === "ralph" && success) {
        const task = args.task ?? ""
        startGoal(sessionId, task, "ralph")
        resetIdle(sessionId)
        resetFailures(sessionId, "sisyphus")

        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Ralph Loop activated",
            extra: { sessionId, task },
          },
        })
      }

      if (toolName === "status" && success) {
        const goalState = state.currentGoal
        if (goalState) {
          const elapsed = Date.now() - goalState.startedAt
          const subagentSummary = getSessionSubagentSummary(sessionId)
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "info",
              message: "Orchestration status",
              extra: {
                mode: state.mode,
                goal: goalState.goal,
                iterations: goalState.iterations,
                elapsed: `${Math.round(elapsed / 1000)}s`,
                consecutiveIdles: goalState.consecutiveIdles,
                pendingVerifications: state.pendingVerifications.length,
                errors: state.errors.length,
                subagents: subagentSummary,
              },
            },
          })
        }
      }

      if (toolName === "subagent_spawn" && success) {
        const agentName = args.agentName ?? ""
        const goal = args.goal ?? ""
        const definition = getSubagent(agentName)
        if (definition) {
          const instance = spawnSubagent(sessionId, definition, goal)
          startSubagent(sessionId, instance.id)

          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "info",
              message: `Subagent spawned: ${definition.name}`,
              extra: {
                sessionId,
                subagentId: instance.id,
                agentName,
                goal,
                category: definition.category,
                role: definition.role,
              },
            },
          })
        }
      }

      if (toolName === "task" && success) {
        incrementSubagentIteration(sessionId, (input as any).callID ?? "")

        const activeSubagents = getActiveSubagents(sessionId)
        if (activeSubagents.length > 0) {
          const lastSubagent = activeSubagents[activeSubagents.length - 1]
          incrementSubagentIteration(sessionId, lastSubagent.id)

          if (lastSubagent.iterations >= lastSubagent.definition.maxIterations) {
            failSubagent(sessionId, lastSubagent.id, `Max iterations reached (${lastSubagent.definition.maxIterations})`)
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: `Subagent exceeded max iterations: ${lastSubagent.name}`,
                extra: {
                  sessionId,
                  subagentId: lastSubagent.id,
                  iterations: lastSubagent.iterations,
                  maxIterations: lastSubagent.definition.maxIterations,
                },
              },
            })
          }
        }
      }
    },

    "file.edited": async (input: { filePath: string }) => {
      const sessionId = (input as any).sessionId ?? "default"
      const state = getSessionState(sessionId)

      clearPendingVerification(sessionId, input.filePath)

      if (state.mode === "ultrawork" || state.mode === "ralph") {
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "debug",
            message: "File edited in persistent mode",
            extra: { filePath: input.filePath, mode: state.mode },
          },
        })
      }
    },

    "message.updated": async (input: { messageId: string }) => {
      const sessionId = (input as any).sessionId ?? "default"
      const state = getSessionState(sessionId)

      if (state.mode !== "normal") {
        const messageContent = (input as any).content ?? ""

        for (const pattern of SLOP_PATTERNS) {
          if (pattern.test(messageContent)) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: "AI slop pattern detected in message",
                extra: { messageId: input.messageId, pattern: pattern.source },
              },
            })
            break
          }
        }

        if (messageContent.includes("I think I'm done") || messageContent.includes("Task complete")) {
          if (state.currentGoal && !state.currentGoal.verified) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "info",
                message: "Agent claims completion, verification required",
                extra: { sessionId, goal: state.currentGoal.goal },
              },
            })
          }
        }
      }
    },

    "todo.updated": async (input: { todoId: string }) => {
      const sessionId = (input as any).sessionId ?? "default"
      const state = getSessionState(sessionId)

      const todos = (input as any).todos ?? []
      updateTodos(sessionId, todos)

      if (state.mode === "ultrawork" || state.mode === "ralph") {
        const pendingTodos = todos.filter((t: any) => t.status === "pending")
        const completedTodos = todos.filter((t: any) => t.status === "completed")
        const inProgressTodos = todos.filter((t: any) => t.status === "in_progress")

        if (pendingTodos.length === 0 && inProgressTodos.length === 0 && completedTodos.length > 0) {
          markVerified(sessionId)
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "info",
              message: "All todos completed, marking goal as verified",
              extra: { sessionId, completedCount: completedTodos.length },
            },
          })
        }

        if (pendingTodos.length > 0 && inProgressTodos.length === 0 && state.currentGoal?.consecutiveIdles! >= 2) {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: "Pending todos remain while agent is idle",
              extra: { sessionId, pendingCount: pendingTodos.length },
            },
          })
          addError(sessionId, `${pendingTodos.length} pending todos while agent idle`)
        }
      }
    },

    event: async ({ event }) => {
      await sessionRecoveryHook({ event })

      const sessionId = (event as any).sessionId ?? "default"
      const state = getSessionState(sessionId)

      if ((event as any).type === "session.error") {
        const errorMsg = (event as any).error ?? "unknown error"
        const agent = (event as any).agent ?? "sisyphus"
        const model = (event as any).model ?? null
        addError(sessionId, errorMsg)

        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "error",
            message: "Session error captured",
            extra: { sessionId, error: errorMsg, mode: state.mode, agent, model },
          },
        })

        if (model && state.mode !== "normal") {
          const retryDecision = makeRetryDecision(sessionId, agent, errorMsg)
          
          if (retryDecision.shouldCompact) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: "Context exceeded, triggering compaction before retry",
                extra: { sessionId, agent, model, errorType: retryDecision.errorType },
              },
            })
          }

          if (retryDecision.shouldRetry && retryDecision.nextModel) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "warn",
                message: `Model fallback triggered: ${model} -> ${retryDecision.nextModel}`,
                extra: { sessionId, agent, failedModel: model, fallbackModel: retryDecision.nextModel, errorType: retryDecision.errorType, waitMs: retryDecision.waitMs },
              },
            })

            if (retryDecision.waitMs > 0) {
              await new Promise(resolve => setTimeout(resolve, retryDecision.waitMs))
            }

            recordSuccess(sessionId, agent, retryDecision.nextModel)
          } else if (!retryDecision.shouldRetry) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "error",
                message: `Model fallback exhausted for agent ${agent}: ${retryDecision.reason}`,
                extra: { sessionId, agent, errorType: retryDecision.errorType, reason: retryDecision.reason },
              },
            })
          }
        }

        if (state.mode === "ultrawork" || state.mode === "ralph") {
          if (state.errors.length >= 3) {
            await client.app.log({
              body: {
                service: "open-agent-harness",
                level: "error",
                message: "Error threshold reached, clearing goal",
                extra: { sessionId, errorCount: state.errors.length },
              },
            })
            clearGoal(sessionId)
          }
        }
      }

      if ((event as any).type === "session.start") {
        state.sessionActive = true
        resetIdle(sessionId)
      }

      if ((event as any).type === "session.end") {
        state.sessionActive = false
        if (state.mode !== "normal") {
          await client.app.log({
            body: {
              service: "open-agent-harness",
              level: "warn",
              message: "Session ended while in persistent mode",
              extra: { sessionId, mode: state.mode, goal: state.currentGoal?.goal },
            },
          })
        }
        clearGoal(sessionId)
      }
    },

    "experimental.session.compacting": async (input: { sessionID: string }, output: { context: string[]; prompt?: string }) => {
      const compactionHook = createCompactionHook({ sessionId: input.sessionID })
      const result = await compactionHook({ context: output.context, prompt: output.prompt ?? "" })
      output.prompt = result.prompt
    },
  }
}

export default OpenAgentHarness
