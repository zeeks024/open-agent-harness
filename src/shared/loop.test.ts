import { describe, it, expect, beforeEach } from "vitest"
import { startGoal, recordCorrection, recordVerification, canContinueLoop, getSessionState } from "./state"
import { verifyGoal, decideLoopAction, buildContinuationMessage } from "./loop"

describe("loop controller", () => {
  beforeEach(() => {
    const sessions = (getSessionState as any).__sessions
    if (sessions) sessions.clear()
  })

  describe("verifyGoal", () => {
    it("returns passed when todos complete, no pending verifications, no errors", () => {
      startGoal("l-1", "simple task", "ultrawork")
      const state = getSessionState("l-1")
      state.todos = [{ id: "1", content: "done", status: "completed", updatedAt: Date.now() }]
      const result = verifyGoal("l-1")
      expect(result.passed).toBe(true)
    })

    it("returns not passed when no todos exist", () => {
      startGoal("l-1b", "no todos", "ultrawork")
      const result = verifyGoal("l-1b")
      expect(result.passed).toBe(false)
    })

    it("returns not passed when pending verifications exist", () => {
      startGoal("l-2", "edit task", "ultrawork")
      const state = getSessionState("l-2")
      state.pendingVerifications.push({ filePath: "src/index.ts", editedAt: Date.now(), verificationPending: true })
      const result = verifyGoal("l-2")
      expect(result.passed).toBe(false)
      expect(result.pendingVerifications).toBe(1)
    })

    it("returns not passed when errors exist", () => {
      startGoal("l-3", "error task", "ultrawork")
      const state = getSessionState("l-3")
      state.errors.push("something failed")
      const result = verifyGoal("l-3")
      expect(result.passed).toBe(false)
      expect(result.errors.length).toBeGreaterThan(0)
    })
  })

  describe("decideLoopAction", () => {
    it("returns done when verification passed", () => {
      startGoal("l-4", "done task", "ultrawork")
      const state = getSessionState("l-4")
      state.todos = [{ id: "1", content: "done", status: "completed", updatedAt: Date.now() }]
      const verification = verifyGoal("l-4")
      const decision = decideLoopAction("l-4", verification)
      expect(decision.action).toBe("done")
    })

    it("returns continue when verification failed and under max corrections", () => {
      startGoal("l-5", "fix task", "ultrawork")
      const state = getSessionState("l-5")
      state.errors.push("error")
      const verification = verifyGoal("l-5")
      const decision = decideLoopAction("l-5", verification)
      expect(decision.action).toBe("continue")
    })

    it("returns abort when max corrections exceeded", () => {
      startGoal("l-6", "hard task", "ultrawork")
      for (let i = 0; i < 6; i++) {
        recordCorrection("l-6", `attempt ${i}`)
      }
      const state = getSessionState("l-6")
      state.errors.push("still broken")
      const verification = verifyGoal("l-6")
      const decision = decideLoopAction("l-6", verification)
      expect(decision.action).toBe("abort")
    })

    it("returns abort when idle >= 5", () => {
      startGoal("l-7", "idle task", "ultrawork")
      const state = getSessionState("l-7")
      state.currentGoal!.consecutiveIdles = 5
      state.errors.push("idle error")
      const verification = verifyGoal("l-7")
      const decision = decideLoopAction("l-7", verification)
      expect(decision.action).toBe("abort")
    })
  })

  describe("buildContinuationMessage", () => {
    it("returns gentle nudge at idle 1-2", () => {
      startGoal("l-8", "nudge task", "ultrawork")
      const verification = verifyGoal("l-8")
      const msg = buildContinuationMessage("l-8", verification, 1)
      expect(msg).toBeDefined()
      expect(msg!.length).toBeGreaterThan(0)
    })

    it("returns aggressive correction at idle 3+", () => {
      startGoal("l-9", "correct task", "ultrawork")
      const state = getSessionState("l-9")
      state.errors.push("error")
      const verification = verifyGoal("l-9")
      const msg = buildContinuationMessage("l-9", verification, 3)
      expect(msg).toBeDefined()
      expect(msg!.includes("idle")).toBe(true)
    })
  })
})
