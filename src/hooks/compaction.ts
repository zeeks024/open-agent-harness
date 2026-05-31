import { getSessionState } from "../shared/state"

export interface CompactionContext {
  sessionId: string
}

export interface CompactionOutput {
  context: unknown[]
  prompt: string
}

/**
 * Creates a compaction hook that preserves critical orchestration state
 * before context compaction occurs.
 *
 * The hook augments (does NOT replace) the compaction prompt with a
 * "Preserved State" section containing: current mode, goal summary,
 * todo status, active agents, pending verifications, and errors.
 */
export function createCompactionHook(ctx: CompactionContext) {
  return async function handleCompaction(output: CompactionOutput): Promise<CompactionOutput> {
    const state = getSessionState(ctx.sessionId)

    const preservedSections: string[] = []

    preservedSections.push(`**Mode:** ${state.mode}`)

    if (state.currentGoal) {
      const g = state.currentGoal
      preservedSections.push(
        `**Goal:** ${g.goal.substring(0, 200)}${g.goal.length > 200 ? "..." : ""}`,
        `**Phase:** ${g.loopPhase} | **Iterations:** ${g.iterations} | **Corrections:** ${g.correctionAttempts}/${g.maxCorrections}`,
      )
    } else {
      preservedSections.push("**Goal:** None (idle)")
    }

    if (state.todos.length > 0) {
      const pending = state.todos.filter((t) => t.status === "pending").length
      const inProgress = state.todos.filter((t) => t.status === "in_progress").length
      const completed = state.todos.filter((t) => t.status === "completed").length
      const cancelled = state.todos.filter((t) => t.status === "cancelled").length
      const currentTodo = state.todos.find((t) => t.status === "in_progress")
      preservedSections.push(
        `**Todos:** ${completed} completed, ${inProgress} in progress, ${pending} pending, ${cancelled} cancelled`,
        currentTodo ? `**Currently working on:** ${currentTodo.content}` : "",
      )
    }

    const activeAgents = extractActiveAgents(output.context)
    if (activeAgents.length > 0) {
      preservedSections.push(`**Active Agents:** ${activeAgents.join(", ")}`)
    }

    if (state.pendingVerifications.length > 0) {
      const files = state.pendingVerifications.map((v) => v.filePath).join(", ")
      preservedSections.push(`**Pending Verifications:** ${files}`)
    }

    if (state.errors.length > 0) {
      preservedSections.push(`**Errors:** ${state.errors.slice(-3).join(" | ")}`)
    }
    if (state.currentGoal?.blockers.length) {
      preservedSections.push(`**Blockers:** ${state.currentGoal.blockers.slice(-3).join(" | ")}`)
    }

    const preservedStateSection = [
      "---",
      "## Preserved State (DO NOT LOSE)",
      "The following state was captured before compaction and must be preserved for recovery:",
      "",
      ...preservedSections.filter(Boolean),
      "",
      "---",
    ].join("\n")

    return {
      ...output,
      prompt: output.prompt + "\n\n" + preservedStateSection,
    }
  }
}

function extractActiveAgents(context: unknown[]): string[] {
  const agents = new Set<string>()
  const contextStr = JSON.stringify(context)

  const agentPattern = /(?:agent|subagent|task)[\s:"]+["']?([a-z]+)["']?/gi
  let match
  while ((match = agentPattern.exec(contextStr)) !== null) {
    const name = match[1].toLowerCase()
    if (["nexus", "quasar", "pulsar", "nova", "nebula", "orbit", "metis", "momus"].includes(name)) {
      agents.add(name)
    }
  }

  return Array.from(agents)
}
