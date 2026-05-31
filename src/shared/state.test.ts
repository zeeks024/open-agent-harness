import { describe, it, expect, beforeEach } from "vitest"
import {
  getSessionState,
  setMode,
  startGoal,
  clearGoal,
  markVerified,
  incrementIdle,
  resetIdle,
  recordToolExecution,
  addPendingVerification,
  clearPendingVerification,
  updateTodos,
  addError,
  setLoopPhase,
  recordCorrection,
  recordVerification,
  canContinueLoop,
} from "./state"

describe("state manager", () => {
  beforeEach(() => {
    const sessions = (getSessionState as any).__sessions
    if (sessions) sessions.clear()
  })

  it("returns fresh state for unknown session", () => {
    const state = getSessionState("test-1")
    expect(state.mode).toBe("normal")
    expect(state.currentGoal).toBeNull()
  })

  it("sets and clears goals", () => {
    startGoal("s-1", "build API", "ultrawork")
    const state = getSessionState("s-1")
    expect(state.currentGoal?.goal).toBe("build API")
    expect(state.mode).toBe("ultrawork")

    clearGoal("s-1")
    expect(getSessionState("s-1").currentGoal).toBeNull()
  })

  it("tracks idle counts on currentGoal", () => {
    startGoal("s-2", "task", "ultrawork")
    expect(incrementIdle("s-2")).toBe(1)
    expect(incrementIdle("s-2")).toBe(2)
    expect(incrementIdle("s-2")).toBe(3)
    expect(getSessionState("s-2").currentGoal?.consecutiveIdles).toBe(3)
    resetIdle("s-2")
    expect(getSessionState("s-2").currentGoal?.consecutiveIdles).toBe(0)
  })

  it("records tool executions", () => {
    recordToolExecution("s-3", "bash", { command: "ls" }, true, 100)
    const state = getSessionState("s-3")
    expect(state.toolHistory.length).toBe(1)
    expect(state.toolHistory[0].tool).toBe("bash")
    expect(state.toolHistory[0].success).toBe(true)
  })

  it("manages pending verifications", () => {
    addPendingVerification("s-4", "src/index.ts")
    addPendingVerification("s-4", "src/hooks.ts")
    const state = getSessionState("s-4")
    expect(state.pendingVerifications.some((v) => v.filePath === "src/index.ts")).toBe(true)
    expect(state.pendingVerifications.some((v) => v.filePath === "src/hooks.ts")).toBe(true)

    clearPendingVerification("s-4", "src/index.ts")
    expect(getSessionState("s-4").pendingVerifications.some((v) => v.filePath === "src/index.ts")).toBe(false)
  })

  it("updates todos", () => {
    updateTodos("s-5", [{ id: "1", status: "completed", content: "task", updatedAt: Date.now() }])
    const state = getSessionState("s-5")
    expect(state.todos.length).toBe(1)
    expect(state.todos[0].status).toBe("completed")
  })

  it("tracks errors with threshold", () => {
    addError("s-6", "error 1")
    addError("s-6", "error 2")
    addError("s-6", "error 3")
    const state = getSessionState("s-6")
    expect(state.errors.length).toBe(3)
  })

  it("manages loop phases", () => {
    startGoal("s-7", "fix", "ultrawork")
    setLoopPhase("s-7", "working")
    expect(getSessionState("s-7").currentGoal?.loopPhase).toBe("working")

    setLoopPhase("s-7", "verifying")
    expect(getSessionState("s-7").currentGoal?.loopPhase).toBe("verifying")
  })

  it("records corrections and checks continuation", () => {
    startGoal("s-8", "fix bug", "ralph")
    recordCorrection("s-8", "try again")
    recordCorrection("s-8", "try harder")

    const state = getSessionState("s-8")
    expect(state.currentGoal?.correctionAttempts).toBe(2)
    expect(canContinueLoop("s-8")).toBe(true)
  })

  it("marks goal verified", () => {
    startGoal("s-9", "done", "ultrawork")
    markVerified("s-9")
    expect(getSessionState("s-9").currentGoal?.verified).toBe(true)
  })

  it("blocks continuation after max corrections", () => {
    startGoal("s-10", "hard fix", "ultrawork")
    for (let i = 0; i < 6; i++) {
      recordCorrection("s-10", `attempt ${i}`)
    }
    expect(canContinueLoop("s-10")).toBe(false)
  })
})
