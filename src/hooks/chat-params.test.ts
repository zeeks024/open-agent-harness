import { describe, it, expect, beforeEach } from "vitest"
import { createChatParamsHook } from "./chat-params"
import { startGoal, getSessionState } from "../shared/state"

describe("chat.params hook", () => {
  beforeEach(() => {
    const sessions = (getSessionState as any).__sessions
    if (sessions) sessions.clear()
  })

  it("applies claude-like defaults for kimi model", async () => {
    const hook = createChatParamsHook()
    const output = {
      temperature: 0.5,
      topP: 0.5,
      topK: 0,
      maxOutputTokens: undefined,
      options: {},
    }

    await hook(
      {
        sessionID: "cp-1",
        agent: "nexus",
        model: { providerID: "opencode-go", name: "kimi-k2.6" } as any,
        provider: {} as any,
        message: {} as any,
      },
      output,
    )

    expect(output.temperature).toBe(1.0)
    expect(output.topP).toBe(0.9)
    expect(output.topK).toBe(40)
  })

  it("applies oracle override for quasar agent", async () => {
    const hook = createChatParamsHook()
    const output = {
      temperature: 1.0,
      topP: 0.9,
      topK: 40,
      maxOutputTokens: undefined,
      options: {},
    }

    await hook(
      {
        sessionID: "cp-2",
        agent: "quasar",
        model: { providerID: "opencode-go", name: "glm-5.1" } as any,
        provider: {} as any,
        message: {} as any,
      },
      output,
    )

    expect(output.temperature).toBe(0.5)
    expect(output.topP).toBe(0.95)
  })

  it("applies ultrawork mode override for maxOutputTokens", async () => {
    startGoal("cp-3", "big task", "ultrawork")
    const hook = createChatParamsHook()
    const output = {
      temperature: 1.0,
      topP: 0.9,
      topK: 40,
      maxOutputTokens: 4096,
      options: {},
    }

    await hook(
      {
        sessionID: "cp-3",
        agent: "nexus",
        model: { providerID: "opencode-go", name: "kimi-k2.6" } as any,
        provider: {} as any,
        message: {} as any,
      },
      output,
    )

    expect(output.maxOutputTokens).toBe(16384)
  })

  it("applies fast model profile for minimax with pulsar agent override", async () => {
    const hook = createChatParamsHook()
    const output = {
      temperature: 1.0,
      topP: 0.9,
      topK: 40,
      maxOutputTokens: undefined,
      options: {},
    }

    await hook(
      {
        sessionID: "cp-4",
        agent: "pulsar",
        model: { providerID: "opencode-go", name: "minimax-m2.7" } as any,
        provider: {} as any,
        message: {} as any,
      },
      output,
    )

    expect(output.temperature).toBe(1.1)
    expect(output.maxOutputTokens).toBe(4096)
  })

  it("applies nebula creativity override", async () => {
    const hook = createChatParamsHook()
    const output = {
      temperature: 0.5,
      topP: 0.5,
      topK: 0,
      maxOutputTokens: undefined,
      options: {},
    }

    await hook(
      {
        sessionID: "cp-5",
        agent: "nebula",
        model: { providerID: "opencode-go", name: "kimi-k2.6" } as any,
        provider: {} as any,
        message: {} as any,
      },
      output,
    )

    expect(output.temperature).toBe(1.1)
  })
})
