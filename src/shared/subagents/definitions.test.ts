import { describe, it, expect } from "vitest"
import {
  SUBAGENTS,
  getSubagent,
  getAllSubagents,
  getSubagentsByRole,
  canDelegate,
  getDelegationChain,
} from "./definitions"

describe("subagent definitions", () => {
  it("defines all 8 agents", () => {
    expect(Object.keys(SUBAGENTS).length).toBe(8)
    expect(SUBAGENTS).toHaveProperty("nexus")
    expect(SUBAGENTS).toHaveProperty("quasar")
    expect(SUBAGENTS).toHaveProperty("pulsar")
    expect(SUBAGENTS).toHaveProperty("nova")
    expect(SUBAGENTS).toHaveProperty("nebula")
    expect(SUBAGENTS).toHaveProperty("orbit")
    expect(SUBAGENTS).toHaveProperty("metis")
    expect(SUBAGENTS).toHaveProperty("momus")
  })

  it("nexus is the orchestrator and can delegate", () => {
    const nexus = getSubagent("nexus")
    expect(nexus?.role).toBe("orchestrator")
    expect(nexus?.canDelegate).toBe(true)
    expect(nexus?.delegateTargets.length).toBeGreaterThan(0)
  })

  it("quasar is read-only (no delegation)", () => {
    const quasar = getSubagent("quasar")
    expect(quasar?.role).toBe("reviewer")
    expect(quasar?.canDelegate).toBe(false)
    expect(quasar?.forbiddenTools).toContain("bash")
    expect(quasar?.forbiddenTools).toContain("write")
  })

  it("pulsar is read-only researcher", () => {
    const pulsar = getSubagent("pulsar")
    expect(pulsar?.role).toBe("researcher")
    expect(pulsar?.canDelegate).toBe(false)
  })

  it("nova is read-only researcher", () => {
    const nova = getSubagent("nova")
    expect(nova?.role).toBe("researcher")
    expect(nova?.canDelegate).toBe(false)
  })

  it("nebula requires verification", () => {
    const nebula = getSubagent("nebula")
    expect(nebula?.role).toBe("implementer")
    expect(nebula?.requiresVerification).toBe(true)
  })

  it("orbit is a specialist with git tools", () => {
    const orbit = getSubagent("orbit")
    expect(orbit?.role).toBe("specialist")
    expect(orbit?.allowedTools).toContain("bash")
  })

  it("getAllSubagents returns all definitions", () => {
    const all = getAllSubagents()
    expect(all.length).toBe(8)
  })

  it("getSubagentsByRole filters correctly", () => {
    const researchers = getSubagentsByRole("researcher")
    expect(researchers.length).toBe(2)
    expect(researchers.map((r: any) => r.name)).toContain("Pulsar")
    expect(researchers.map((r: any) => r.name)).toContain("Nova")
  })

  it("canDelegate allows nexus -> quasar", () => {
    expect(canDelegate("nexus", "quasar")).toBe(true)
  })

  it("canDelegate blocks quasar -> nexus", () => {
    expect(canDelegate("quasar", "nexus")).toBe(false)
  })

  it("canDelegate blocks unknown agents", () => {
    expect(canDelegate("unknown", "nexus")).toBe(false)
  })

  it("getDelegationChain returns targets for nexus", () => {
    const chain = getDelegationChain("nexus")
    expect(chain.length).toBeGreaterThan(0)
    expect(chain).toContain("quasar")
  })

  it("getDelegationChain returns empty for non-delegating agents", () => {
    expect(getDelegationChain("quasar")).toEqual([])
  })
})
