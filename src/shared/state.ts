export type Mode = "normal" | "ultrawork" | "ralph"
export type LoopPhase = "idle" | "working" | "verifying" | "correcting" | "done" | "aborted"

export interface VerificationResult {
  passed: boolean
  todosComplete: boolean
  pendingVerifications: number
  errors: string[]
  blockers: string[]
  summary: string
}

export interface GoalState {
  goal: string
  mode: Mode
  startedAt: number
  iterations: number
  lastActivity: number
  consecutiveIdles: number
  verified: boolean
  blockers: string[]
  correctionAttempts: number
  lastCorrectionPrompt: string | null
  loopPhase: LoopPhase
  lastVerification: VerificationResult | null
  maxCorrections: number
}

export interface ToolExecution {
  tool: string
  args: Record<string, unknown>
  timestamp: number
  success: boolean
  duration: number
}

export interface FileEdit {
  filePath: string
  editedAt: number
  verificationPending: boolean
}

export interface TodoEntry {
  id: string
  content: string
  status: "pending" | "in_progress" | "completed" | "cancelled"
  updatedAt: number
}

export interface OrchestrationState {
  mode: Mode
  currentGoal: GoalState | null
  toolHistory: ToolExecution[]
  pendingVerifications: FileEdit[]
  todos: TodoEntry[]
  errors: string[]
  sessionActive: boolean
}

const DEFAULT_STATE: OrchestrationState = {
  mode: "normal",
  currentGoal: null,
  toolHistory: [],
  pendingVerifications: [],
  todos: [],
  errors: [],
  sessionActive: false,
}

const state: Map<string, OrchestrationState> = new Map()

export function getSessionState(sessionId: string): OrchestrationState {
  if (!state.has(sessionId)) {
    state.set(sessionId, { ...DEFAULT_STATE })
  }
  return state.get(sessionId)!
}

export function setMode(sessionId: string, mode: Mode) {
  const s = getSessionState(sessionId)
  s.mode = mode
  if (s.currentGoal) {
    s.currentGoal.mode = mode
  }
}

export function startGoal(sessionId: string, goal: string, mode: Mode) {
  const s = getSessionState(sessionId)
  const maxCorrections = mode === "ralph" ? 10 : 5
  s.mode = mode
  s.currentGoal = {
    goal,
    mode,
    startedAt: Date.now(),
    iterations: 0,
    lastActivity: Date.now(),
    consecutiveIdles: 0,
    verified: false,
    blockers: [],
    correctionAttempts: 0,
    lastCorrectionPrompt: null,
    loopPhase: "working",
    lastVerification: null,
    maxCorrections,
  }
  s.errors = []
  s.pendingVerifications = []
}

export function clearGoal(sessionId: string) {
  const s = getSessionState(sessionId)
  s.currentGoal = null
  s.mode = "normal"
}

export function recordToolExecution(sessionId: string, tool: string, args: Record<string, unknown>, success: boolean, duration: number) {
  const s = getSessionState(sessionId)
  s.toolHistory.push({ tool, args, timestamp: Date.now(), success, duration })
  if (s.currentGoal) {
    s.currentGoal.lastActivity = Date.now()
    s.currentGoal.iterations++
  }
}

export function addPendingVerification(sessionId: string, filePath: string) {
  const s = getSessionState(sessionId)
  s.pendingVerifications.push({ filePath, editedAt: Date.now(), verificationPending: true })
}

export function clearPendingVerification(sessionId: string, filePath: string) {
  const s = getSessionState(sessionId)
  s.pendingVerifications = s.pendingVerifications.filter((v) => v.filePath !== filePath)
}

export function updateTodos(sessionId: string, todos: TodoEntry[]) {
  const s = getSessionState(sessionId)
  s.todos = todos
}

export function addError(sessionId: string, error: string) {
  const s = getSessionState(sessionId)
  s.errors.push(error)
  if (s.currentGoal) {
    s.currentGoal.blockers.push(error)
  }
}

export function incrementIdle(sessionId: string): number {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.consecutiveIdles++
    return s.currentGoal.consecutiveIdles
  }
  return 0
}

export function resetIdle(sessionId: string) {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.consecutiveIdles = 0
  }
}

export function markVerified(sessionId: string) {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.verified = true
    s.currentGoal.loopPhase = "done"
  }
}

export function recordCorrection(sessionId: string, prompt: string) {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.correctionAttempts++
    s.currentGoal.lastCorrectionPrompt = prompt
    s.currentGoal.loopPhase = "correcting"
    s.currentGoal.consecutiveIdles = 0
  }
}

export function setLoopPhase(sessionId: string, phase: LoopPhase) {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.loopPhase = phase
  }
}

export function recordVerification(sessionId: string, result: VerificationResult) {
  const s = getSessionState(sessionId)
  if (s.currentGoal) {
    s.currentGoal.lastVerification = result
    s.currentGoal.loopPhase = result.passed ? "done" : "correcting"
  }
}

export function canContinueLoop(sessionId: string): boolean {
  const s = getSessionState(sessionId)
  if (!s.currentGoal) return false
  const g = s.currentGoal
  return g.correctionAttempts < g.maxCorrections && g.consecutiveIdles < 5
}
