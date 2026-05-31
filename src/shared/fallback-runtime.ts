import { getFallbackChain, getAgentDefaultModel, type FallbackEntry } from "./fallbacks"

export interface FallbackAttempt {
  model: string
  provider: string
  error: string
  errorType: "rate_limit" | "context_exceeded" | "model_error" | "unknown"
  timestamp: number
  retryAfter?: number
}

export interface AgentFallbackState {
  agent: string
  failedModels: Set<string>
  attempts: FallbackAttempt[]
  currentModel: string | null
  exhausted: boolean
  consecutiveFailures: number
  lastRetryAt: number | null
  backoffMs: number
}

const MAX_BACKOFF_MS = 30000
const BASE_BACKOFF_MS = 1000

const RATE_LIMIT_PATTERNS = [
  /rate.?limit/i,
  /too many requests/i,
  /429/i,
  /throttl/i,
  /quota exceeded/i,
  /usage limit/i,
  /capacity exceeded/i,
]

const CONTEXT_EXCEEDED_PATTERNS = [
  /context.?length/i,
  /context window/i,
  /token limit/i,
  /maximum context/i,
  /input length/i,
  /prompt too long/i,
  /4096/i,
  /8192/i,
  /32768/i,
  /128000/i,
]

const MODEL_ERROR_PATTERNS = [
  /model.*not found/i,
  /invalid model/i,
  /model.*unsupported/i,
  /model.*deprecated/i,
  /provider.*error/i,
  /5\d{2}/,
]

function classifyError(error: string): FallbackAttempt["errorType"] {
  const lower = error.toLowerCase()
  for (const pattern of RATE_LIMIT_PATTERNS) {
    if (pattern.test(lower)) return "rate_limit"
  }
  for (const pattern of CONTEXT_EXCEEDED_PATTERNS) {
    if (pattern.test(lower)) return "context_exceeded"
  }
  for (const pattern of MODEL_ERROR_PATTERNS) {
    if (pattern.test(lower)) return "model_error"
  }
  return "unknown"
}

function calculateBackoff(consecutiveFailures: number, errorType: FallbackAttempt["errorType"]): number {
  let backoff = BASE_BACKOFF_MS * Math.pow(2, consecutiveFailures - 1)
  if (errorType === "rate_limit") {
    backoff *= 2
  }
  return Math.min(backoff, MAX_BACKOFF_MS)
}

function getAgentState(sessionId: string, agent: string): AgentFallbackState {
  if (!sessionState.has(sessionId)) {
    sessionState.set(sessionId, new Map())
  }
  const agentMap = sessionState.get(sessionId)!
  if (!agentMap.has(agent)) {
    agentMap.set(agent, {
      agent,
      failedModels: new Set(),
      attempts: [],
      currentModel: null,
      exhausted: false,
      consecutiveFailures: 0,
      lastRetryAt: null,
      backoffMs: BASE_BACKOFF_MS,
    })
  }
  return agentMap.get(agent)!
}

const sessionState: Map<string, Map<string, AgentFallbackState>> = new Map()

export function recordFailure(sessionId: string, agent: string, model: string, error: string): FallbackResult {
  const state = getAgentState(sessionId, agent)
  const errorType = classifyError(error)
  
  state.failedModels.add(model)
  state.consecutiveFailures++
  state.backoffMs = calculateBackoff(state.consecutiveFailures, errorType)
  
  const attempt: FallbackAttempt = {
    model,
    provider: model.split("/")[0] ?? "unknown",
    error,
    errorType,
    timestamp: Date.now(),
  }
  
  if (errorType === "rate_limit") {
    const match = error.match(/retry after[:\s]*(\d+)/i)
    if (match) {
      attempt.retryAfter = parseInt(match[1], 10) * 1000
    }
  }
  
  state.attempts.push(attempt)
  state.lastRetryAt = Date.now()

  const next = getNextModel(sessionId, agent)
  if (!next) {
    state.exhausted = true
    return { success: false, reason: "all_models_exhausted", fallbackModel: null, attempts: [...state.attempts], errorType }
  }

  state.currentModel = next
  return { success: true, reason: "fallback_available", fallbackModel: next, attempts: [...state.attempts], errorType, backoffMs: state.backoffMs }
}

export function getNextModel(sessionId: string, agent: string): string | null {
  const state = getAgentState(sessionId, agent)
  const chain = getFallbackChain(agent)

  for (const entry of chain) {
    if (!state.failedModels.has(entry.model)) {
      return entry.model
    }
  }
  return null
}

export function recordSuccess(sessionId: string, agent: string, model: string): void {
  const state = getAgentState(sessionId, agent)
  state.failedModels.delete(model)
  state.exhausted = false
  state.consecutiveFailures = 0
  state.backoffMs = BASE_BACKOFF_MS
}

export function resetFailures(sessionId: string, agent: string) {
  const state = getAgentState(sessionId, agent)
  state.failedModels.clear()
  state.exhausted = false
  state.currentModel = null
  state.consecutiveFailures = 0
  state.backoffMs = BASE_BACKOFF_MS
  state.lastRetryAt = null
}

export function isExhausted(sessionId: string, agent: string): boolean {
  const state = getAgentState(sessionId, agent)
  return state.exhausted
}

export function getFailedModels(sessionId: string, agent: string): string[] {
  const state = getAgentState(sessionId, agent)
  return [...state.failedModels]
}

export function getFallbackAttempts(sessionId: string, agent: string): FallbackAttempt[] {
  const state = getAgentState(sessionId, agent)
  return [...state.attempts]
}

export function getBackoffInfo(sessionId: string, agent: string): { shouldWait: boolean; waitMs: number; reason: string } {
  const state = getAgentState(sessionId, agent)
  
  if (state.consecutiveFailures === 0) {
    return { shouldWait: false, waitMs: 0, reason: "no_failures" }
  }
  
  if (state.lastRetryAt === null) {
    return { shouldWait: false, waitMs: 0, reason: "no_recent_retry" }
  }
  
  const elapsed = Date.now() - state.lastRetryAt
  if (elapsed >= state.backoffMs) {
    return { shouldWait: false, waitMs: 0, reason: "backoff_expired" }
  }
  
  const lastAttempt = state.attempts[state.attempts.length - 1]
  if (lastAttempt?.retryAfter && lastAttempt.retryAfter > elapsed) {
    return { shouldWait: true, waitMs: lastAttempt.retryAfter - elapsed, reason: "rate_limit_retry_after" }
  }
  
  return { shouldWait: true, waitMs: state.backoffMs - elapsed, reason: "exponential_backoff" }
}

export function shouldRetry(sessionId: string, agent: string): { canRetry: boolean; model: string | null; waitMs: number; reason: string } {
  const state = getAgentState(sessionId, agent)
  
  if (state.exhausted) {
    return { canRetry: false, model: null, waitMs: 0, reason: "all_models_exhausted" }
  }
  
  const backoff = getBackoffInfo(sessionId, agent)
  if (backoff.shouldWait) {
    return { canRetry: false, model: null, waitMs: backoff.waitMs, reason: `backoff_active: ${backoff.reason}` }
  }
  
  const nextModel = getNextModel(sessionId, agent)
  if (!nextModel) {
    state.exhausted = true
    return { canRetry: false, model: null, waitMs: 0, reason: "no_fallback_available" }
  }
  
  return { canRetry: true, model: nextModel, waitMs: 0, reason: "fallback_available" }
}

export interface RetryDecision {
  shouldRetry: boolean
  nextModel: string | null
  waitMs: number
  reason: string
  errorType: FallbackAttempt["errorType"] | null
  shouldCompact: boolean
}

export function makeRetryDecision(sessionId: string, agent: string, lastError: string): RetryDecision {
  const errorType = classifyError(lastError)
  
  if (errorType === "context_exceeded") {
    return {
      shouldRetry: false,
      nextModel: null,
      waitMs: 0,
      reason: "context_exceeded_requires_compaction",
      errorType,
      shouldCompact: true,
    }
  }
  
  const retry = shouldRetry(sessionId, agent)
  
  return {
    shouldRetry: retry.canRetry,
    nextModel: retry.model,
    waitMs: retry.waitMs,
    reason: retry.reason,
    errorType,
    shouldCompact: false,
  }
}

export interface FallbackResult {
  success: boolean
  reason: string
  fallbackModel: string | null
  attempts: FallbackAttempt[]
  errorType: FallbackAttempt["errorType"]
  backoffMs?: number
}

export function resolveModelWithFallback(agent: string, availableProviders: string[], failedModels: Set<string> = new Set()): string {
  const chain = getFallbackChain(agent)

  for (const entry of chain) {
    if (failedModels.has(entry.model)) continue
    if (availableProviders.includes(entry.provider)) {
      return entry.model
    }
  }

  for (const entry of chain) {
    if (!failedModels.has(entry.model)) {
      return entry.model
    }
  }

  return getAgentDefaultModel(agent)
}

export function clearSessionState(sessionId: string) {
  sessionState.delete(sessionId)
}
