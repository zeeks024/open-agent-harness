import {
  getSessionState,
  type VerificationResult,
  recordVerification,
  recordCorrection,
  canContinueLoop,
  setLoopPhase,
  markVerified,
} from "./state"

export interface LoopDecision {
  action: "continue" | "abort" | "done"
  message?: string
  reason: string
}

export function verifyGoal(sessionId: string): VerificationResult {
  const s = getSessionState(sessionId)
  const g = s.currentGoal

  if (!g) {
    return {
      passed: false,
      todosComplete: false,
      pendingVerifications: 0,
      errors: ["No active goal"],
      blockers: [],
      summary: "No goal to verify",
    }
  }

  const todosComplete = s.todos.length > 0 && s.todos.every((t) => t.status === "completed" || t.status === "cancelled")
  const pendingCount = s.pendingVerifications.length
  const errorList = s.errors.slice(-5)
  const blockerList = g.blockers.slice(-5)

  const passed = g.verified || (todosComplete && pendingCount === 0 && errorList.length === 0)

  const result: VerificationResult = {
    passed,
    todosComplete,
    pendingVerifications: pendingCount,
    errors: errorList,
    blockers: blockerList,
    summary: buildVerificationSummary(g, todosComplete, pendingCount, errorList),
  }

  recordVerification(sessionId, result)
  return result
}

function buildVerificationSummary(
  goal: { goal: string; iterations: number; mode: string },
  todosComplete: boolean,
  pendingCount: number,
  errors: string[],
): string {
  const parts: string[] = []
  parts.push(`Goal: ${goal.goal}`)
  parts.push(`Iterations: ${goal.iterations}`)
  parts.push(`Todos: ${todosComplete ? "all complete" : "pending remain"}`)
  if (pendingCount > 0) parts.push(`Pending verifications: ${pendingCount}`)
  if (errors.length > 0) parts.push(`Errors: ${errors.join("; ")}`)
  return parts.join("\n")
}

export function generateCorrectionPrompt(sessionId: string, verification: VerificationResult): string {
  const s = getSessionState(sessionId)
  const g = s.currentGoal

  if (!g) return "No active goal."

  const parts: string[] = []
  parts.push(`[open-agent-harness: verification failed]`)
  parts.push("")
  parts.push(`Your previous attempt did not achieve the goal. Here is what went wrong:`)
  parts.push("")

  if (!verification.todosComplete) {
    const pending = s.todos.filter((t) => t.status === "pending" || t.status === "in_progress")
    if (pending.length > 0) {
      parts.push(`**Pending todos:**`)
      for (const t of pending) {
        parts.push(`- [ ] ${t.content}`)
      }
      parts.push("")
    }
  }

  if (verification.pendingVerifications > 0) {
    parts.push(`**Files pending verification:** ${s.pendingVerifications.map((f) => f.filePath).join(", ")}`)
    parts.push("")
  }

  if (verification.errors.length > 0) {
    parts.push(`**Errors encountered:**`)
    for (const e of verification.errors) {
      parts.push(`- ${e}`)
    }
    parts.push("")
  }

  if (verification.blockers.length > 0) {
    parts.push(`**Blockers:**`)
    for (const b of verification.blockers) {
      parts.push(`- ${b}`)
    }
    parts.push("")
  }

  parts.push(`**Goal:** ${g.goal}`)
  parts.push("")
  parts.push(`Correction attempt ${g.correctionAttempts + 1}/${g.maxCorrections}. Review the issues above and continue working.`)
  parts.push(`Do NOT claim completion until all todos are done and all verifications pass.`)

  return parts.join("\n")
}

export function decideLoopAction(sessionId: string, verification: VerificationResult): LoopDecision {
  const s = getSessionState(sessionId)
  const g = s.currentGoal

  if (!g) {
    return { action: "abort", reason: "No active goal" }
  }

  if (verification.passed || g.verified) {
    markVerified(sessionId)
    return { action: "done", reason: "Goal verified successfully" }
  }

  if (!canContinueLoop(sessionId)) {
    if (g.correctionAttempts >= g.maxCorrections) {
      return {
        action: "abort",
        reason: `Max correction attempts reached (${g.maxCorrections})`,
        message: `Aborted: ${g.maxCorrections} correction attempts exhausted without achieving goal. Manual intervention needed.`,
      }
    }
    if (g.consecutiveIdles >= 5) {
      return {
        action: "abort",
        reason: "Too many consecutive idles - agent appears stuck",
        message: "Aborted: Agent unresponsive after multiple idle cycles.",
      }
    }
  }

  if (g.mode === "ultrawork" && g.iterations > 100) {
    return {
      action: "abort",
      reason: "Ultrawork iteration limit exceeded (100)",
      message: "Aborted: Ultrawork exceeded 100 iterations without completing goal.",
    }
  }

  if (g.mode === "ralph" && g.iterations > 200) {
    return {
      action: "abort",
      reason: "Ralph iteration limit exceeded (200)",
      message: "Aborted: Ralph loop exceeded 200 iterations without completing goal.",
    }
  }

  const correctionPrompt = generateCorrectionPrompt(sessionId, verification)
  recordCorrection(sessionId, correctionPrompt)
  setLoopPhase(sessionId, "correcting")

  return {
    action: "continue",
    message: correctionPrompt,
    reason: `Verification failed, correction attempt ${g.correctionAttempts}/${g.maxCorrections}`,
  }
}

export function buildContinuationMessage(sessionId: string, verification: VerificationResult, idleCount: number): string {
  const s = getSessionState(sessionId)
  const g = s.currentGoal

  if (!g) return ""

  const mode = g.mode === "ultrawork" ? "Ultrawork" : "Ralph Loop"
  const parts: string[] = []

  parts.push(`[${mode} continuation - idle cycle ${idleCount}]`)
  parts.push("")

  if (idleCount <= 2) {
    parts.push("You appear to be idle. If you're still working, continue with your next step.")
    parts.push(`Current goal: ${g.goal}`)
    if (s.todos.length > 0) {
      const pending = s.todos.filter((t) => t.status !== "completed" && t.status !== "cancelled")
      if (pending.length > 0) {
        parts.push(`Remaining work: ${pending.length} todo(s) pending`)
      }
    }
  } else {
    parts.push("You've been idle multiple times without completing the goal.")
    parts.push(`Goal: ${g.goal}`)
    parts.push(`Iterations: ${g.iterations}, Corrections: ${g.correctionAttempts}/${g.maxCorrections}`)
    parts.push("")

    if (verification.errors.length > 0) {
      parts.push("Errors to address:")
      for (const e of verification.errors) {
        parts.push(`- ${e}`)
      }
      parts.push("")
    }

    parts.push("Take a different approach. Review what you've tried and what failed.")
  }

  return parts.join("\n")
}
