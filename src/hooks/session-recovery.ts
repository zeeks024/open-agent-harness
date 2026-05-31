import type { Hooks, PluginInput } from "@opencode-ai/plugin"

interface SessionErrorState {
  errorCount: number
  lastErrorType: string | null
  suggestedRestart: boolean
}

const errorStates: Map<string, SessionErrorState> = new Map()

function getOrCreateState(sessionId: string): SessionErrorState {
  if (!errorStates.has(sessionId)) {
    errorStates.set(sessionId, {
      errorCount: 0,
      lastErrorType: null,
      suggestedRestart: false,
    })
  }
  return errorStates.get(sessionId)!
}

export function getErrorCount(sessionId: string): number {
  const state = errorStates.get(sessionId)
  return state?.errorCount ?? 0
}

export function clearErrorCount(sessionId: string): void {
  const state = errorStates.get(sessionId)
  if (state) {
    state.errorCount = 0
    state.lastErrorType = null
    state.suggestedRestart = false
  }
}

function isRateLimitError(error: string): boolean {
  const lower = error.toLowerCase()
  return (
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("429") ||
    lower.includes("throttl")
  )
}

function isContextWindowExceeded(error: string): boolean {
  const lower = error.toLowerCase()
  return (
    lower.includes("context length") ||
    lower.includes("context window") ||
    lower.includes("token limit") ||
    lower.includes("maximum context") ||
    lower.includes("input length")
  )
}

export function createSessionRecoveryHook(
  ctx: PluginInput,
): NonNullable<Hooks["event"]> {
  return async (input: { event: unknown }) => {
    const event = input.event as Record<string, unknown>
    const sessionId = (event.sessionId as string) ?? "default"
    const eventType = event.type as string
    const { client } = ctx

    if (eventType === "session.error") {
      const state = getOrCreateState(sessionId)
      const errorMsg = (event.error as string) ?? "unknown error"

      state.errorCount++
      state.lastErrorType = errorMsg

      await client.app.log({
        body: {
          service: "open-agent-harness",
          level: "error",
          message: `Session recovery: error #${state.errorCount}`,
          extra: { sessionId, error: errorMsg, totalErrors: state.errorCount },
        },
      })

      if (state.errorCount >= 5 && !state.suggestedRestart) {
        state.suggestedRestart = true
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "error",
            message: "Session recovery: error threshold reached, suggesting session restart",
            extra: { sessionId, errorCount: state.errorCount },
          },
        })
      }

      if (isRateLimitError(errorMsg)) {
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "warn",
            message: "Session recovery: rate limit detected, suggesting retry with backoff",
            extra: { sessionId, suggestion: "Wait 30s and retry, or switch to a different model" },
          },
        })
      }

      if (isContextWindowExceeded(errorMsg)) {
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "warn",
            message: "Session recovery: context window exceeded, suggesting context compaction",
            extra: { sessionId, suggestion: "Use /compact or start a new session with a summary of current progress" },
          },
        })
      }
    }

    if (eventType === "session.compacted") {
      const state = getOrCreateState(sessionId)

      await client.app.log({
        body: {
          service: "open-agent-harness",
          level: "info",
          message: "Session recovery: context was compacted, preserving goal state",
          extra: {
            sessionId,
            errorCountBeforeCompaction: state.errorCount,
            suggestion: "Goal state preserved across compaction boundary",
          },
        },
      })
    }
  }
}

export function resetSessionRecovery(sessionId: string): void {
  errorStates.delete(sessionId)
}
