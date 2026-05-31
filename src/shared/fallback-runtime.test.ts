import { describe, it, expect, beforeEach } from "vitest"
import {
  recordFailure,
  recordSuccess,
  resetFailures,
  getNextModel,
  isExhausted,
  getFailedModels,
  getFallbackAttempts,
  getBackoffInfo,
  shouldRetry,
  makeRetryDecision,
  resolveModelWithFallback,
  clearSessionState,
} from "./fallback-runtime"

describe("fallback runtime", () => {
  const TEST_SESSION = "test-session"
  const TEST_AGENT = "nexus"

  beforeEach(() => {
    clearSessionState(TEST_SESSION)
  })

  describe("recordFailure", () => {
    it("records a failure and returns next model", () => {
      const result = recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "rate limit error")
      expect(result.success).toBe(true)
      expect(result.fallbackModel).toBe("opencode-go/kimi-k2.6")
      expect(result.errorType).toBe("rate_limit")
    })

    it("classifies rate limit errors", () => {
      const errors = [
        "rate limit exceeded",
        "429 Too Many Requests",
        "throttled by provider",
        "quota exceeded",
        "usage limit reached",
        "capacity exceeded",
      ]
      for (const error of errors) {
        const result = recordFailure(TEST_SESSION, TEST_AGENT, `test/model-${error}`, error)
        expect(result.errorType).toBe("rate_limit")
        clearSessionState(TEST_SESSION)
      }
    })

    it("classifies context exceeded errors", () => {
      const errors = [
        "context length exceeded",
        "context window too large",
        "token limit reached",
        "maximum context exceeded",
        "input length too long",
        "prompt too long for model",
      ]
      for (const error of errors) {
        const result = recordFailure(TEST_SESSION, TEST_AGENT, `test/model-${error}`, error)
        expect(result.errorType).toBe("context_exceeded")
        clearSessionState(TEST_SESSION)
      }
    })

    it("classifies model errors", () => {
      const errors = [
        "model not found",
        "invalid model name",
        "model unsupported",
        "model deprecated",
        "provider error occurred",
        "502 Bad Gateway",
      ]
      for (const error of errors) {
        const result = recordFailure(TEST_SESSION, TEST_AGENT, `test/model-${error}`, error)
        expect(result.errorType).toBe("model_error")
        clearSessionState(TEST_SESSION)
      }
    })

    it("classifies unknown errors", () => {
      const result = recordFailure(TEST_SESSION, TEST_AGENT, "test/model", "something went wrong")
      expect(result.errorType).toBe("unknown")
    })

    it("returns exhausted when all models fail", () => {
      const chain = ["anthropic/claude-opus-4-7", "opencode-go/kimi-k2.6", "kimi-for-coding/k2p5", "opencode-go/glm-5.1", "openai/gpt-5.5"]
      for (const model of chain) {
        recordFailure(TEST_SESSION, TEST_AGENT, model, "error")
      }
      const result = recordFailure(TEST_SESSION, TEST_AGENT, "openai/gpt-5.5", "final error")
      expect(result.success).toBe(false)
      expect(result.reason).toBe("all_models_exhausted")
    })
  })

  describe("getNextModel", () => {
    it("returns first model when no failures", () => {
      const next = getNextModel(TEST_SESSION, TEST_AGENT)
      expect(next).toBe("anthropic/claude-opus-4-7")
    })

    it("skips failed models", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      const next = getNextModel(TEST_SESSION, TEST_AGENT)
      expect(next).toBe("opencode-go/kimi-k2.6")
    })

    it("returns null when all models exhausted", () => {
      const chain = ["anthropic/claude-opus-4-7", "opencode-go/kimi-k2.6", "kimi-for-coding/k2p5", "opencode-go/glm-5.1", "openai/gpt-5.5"]
      for (const model of chain) {
        recordFailure(TEST_SESSION, TEST_AGENT, model, "error")
      }
      expect(getNextModel(TEST_SESSION, TEST_AGENT)).toBeNull()
    })
  })

  describe("recordSuccess", () => {
    it("clears failed models on success", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      expect(getFailedModels(TEST_SESSION, TEST_AGENT)).toContain("anthropic/claude-opus-4-7")

      recordSuccess(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7")
      expect(getFailedModels(TEST_SESSION, TEST_AGENT)).not.toContain("anthropic/claude-opus-4-7")
    })

    it("resets consecutive failures", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      recordSuccess(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7")
      const backoff = getBackoffInfo(TEST_SESSION, TEST_AGENT)
      expect(backoff.shouldWait).toBe(false)
    })
  })

  describe("resetFailures", () => {
    it("clears all failure state", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      recordFailure(TEST_SESSION, TEST_AGENT, "opencode-go/kimi-k2.6", "error")

      resetFailures(TEST_SESSION, TEST_AGENT)
      expect(getFailedModels(TEST_SESSION, TEST_AGENT)).toHaveLength(0)
      expect(isExhausted(TEST_SESSION, TEST_AGENT)).toBe(false)
      expect(getNextModel(TEST_SESSION, TEST_AGENT)).toBe("anthropic/claude-opus-4-7")
    })
  })

  describe("isExhausted", () => {
    it("returns false initially", () => {
      expect(isExhausted(TEST_SESSION, TEST_AGENT)).toBe(false)
    })

    it("returns true when all models fail", () => {
      const chain = ["anthropic/claude-opus-4-7", "opencode-go/kimi-k2.6", "kimi-for-coding/k2p5", "opencode-go/glm-5.1", "openai/gpt-5.5"]
      for (const model of chain) {
        recordFailure(TEST_SESSION, TEST_AGENT, model, "error")
      }
      expect(isExhausted(TEST_SESSION, TEST_AGENT)).toBe(true)
    })
  })

  describe("getFailedModels", () => {
    it("returns empty array initially", () => {
      expect(getFailedModels(TEST_SESSION, TEST_AGENT)).toHaveLength(0)
    })

    it("tracks failed models", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      recordFailure(TEST_SESSION, TEST_AGENT, "opencode-go/kimi-k2.6", "error")
      const failed = getFailedModels(TEST_SESSION, TEST_AGENT)
      expect(failed).toContain("anthropic/claude-opus-4-7")
      expect(failed).toContain("opencode-go/kimi-k2.6")
    })
  })

  describe("getFallbackAttempts", () => {
    it("returns empty array initially", () => {
      expect(getFallbackAttempts(TEST_SESSION, TEST_AGENT)).toHaveLength(0)
    })

    it("records all attempts", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error 1")
      recordFailure(TEST_SESSION, TEST_AGENT, "opencode-go/kimi-k2.6", "error 2")
      const attempts = getFallbackAttempts(TEST_SESSION, TEST_AGENT)
      expect(attempts).toHaveLength(2)
      expect(attempts[0].model).toBe("anthropic/claude-opus-4-7")
      expect(attempts[1].model).toBe("opencode-go/kimi-k2.6")
    })
  })

  describe("getBackoffInfo", () => {
    it("returns no wait when no failures", () => {
      const backoff = getBackoffInfo(TEST_SESSION, TEST_AGENT)
      expect(backoff.shouldWait).toBe(false)
      expect(backoff.reason).toBe("no_failures")
    })

    it("calculates exponential backoff after failures", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      const backoff = getBackoffInfo(TEST_SESSION, TEST_AGENT)
      expect(backoff.shouldWait).toBe(true)
      expect(backoff.waitMs).toBeGreaterThan(0)
    })

    it("rate limit errors have higher backoff", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "429 rate limit exceeded")
      const rateLimitBackoff = getBackoffInfo(TEST_SESSION, TEST_AGENT)

      clearSessionState(TEST_SESSION)
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "unknown error")
      const unknownBackoff = getBackoffInfo(TEST_SESSION, TEST_AGENT)

      expect(rateLimitBackoff.waitMs).toBeGreaterThanOrEqual(unknownBackoff.waitMs)
    })
  })

  describe("shouldRetry", () => {
    it("blocks retry when backoff is active", () => {
      recordFailure(TEST_SESSION, TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      const retry = shouldRetry(TEST_SESSION, TEST_AGENT)
      expect(retry.canRetry).toBe(false)
      expect(retry.reason).toMatch(/backoff_active/)
    })

    it("blocks retry when exhausted", () => {
      const chain = ["anthropic/claude-opus-4-7", "opencode-go/kimi-k2.6", "kimi-for-coding/k2p5", "opencode-go/glm-5.1", "openai/gpt-5.5"]
      for (const model of chain) {
        recordFailure(TEST_SESSION, TEST_AGENT, model, "error")
      }
      const retry = shouldRetry(TEST_SESSION, TEST_AGENT)
      expect(retry.canRetry).toBe(false)
    })
  })

  describe("makeRetryDecision", () => {
    it("triggers compaction for context exceeded", () => {
      const decision = makeRetryDecision(TEST_SESSION, TEST_AGENT, "context length exceeded")
      expect(decision.shouldRetry).toBe(false)
      expect(decision.shouldCompact).toBe(true)
      expect(decision.errorType).toBe("context_exceeded")
    })

    it("returns correct model for rate limit errors", () => {
      resetFailures(TEST_SESSION, TEST_AGENT)
      const decision = makeRetryDecision(TEST_SESSION, TEST_AGENT, "429 rate limit")
      expect(decision.shouldRetry).toBe(true)
      expect(decision.errorType).toBe("rate_limit")
      expect(decision.shouldCompact).toBe(false)
    })

    it("allows retry for unknown errors", () => {
      const decision = makeRetryDecision(TEST_SESSION, TEST_AGENT, "something went wrong")
      expect(decision.shouldRetry).toBe(true)
      expect(decision.errorType).toBe("unknown")
    })
  })

  describe("resolveModelWithFallback", () => {
    it("returns best available model", () => {
      const model = resolveModelWithFallback("nexus", ["anthropic"])
      expect(model).toBe("anthropic/claude-opus-4-7")
    })

    it("skips failed models", () => {
      const failed = new Set(["anthropic/claude-opus-4-7"])
      const model = resolveModelWithFallback("nexus", ["anthropic"], failed)
      expect(model).toBe("opencode-go/kimi-k2.6")
    })

    it("falls back to any provider if preferred unavailable", () => {
      const model = resolveModelWithFallback("nexus", ["unknown-provider"])
      expect(model).toBeTruthy()
    })

    it("returns default model as last resort", () => {
      const failed = new Set(["anthropic/claude-opus-4-7", "opencode-go/kimi-k2.6", "kimi-for-coding/k2p5", "opencode-go/glm-5.1", "openai/gpt-5.5"])
      const model = resolveModelWithFallback("nexus", [], failed)
      expect(model).toBe("anthropic/claude-opus-4-7")
    })
  })

  describe("session isolation", () => {
    it("keeps session state separate", () => {
      recordFailure("session-1", TEST_AGENT, "anthropic/claude-opus-4-7", "error")
      expect(getFailedModels("session-1", TEST_AGENT)).toContain("anthropic/claude-opus-4-7")
      expect(getFailedModels("session-2", TEST_AGENT)).toHaveLength(0)
    })
  })
})
