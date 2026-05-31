/**
 * BackgroundManager - Manages background tasks with polling, concurrency control,
 * and provider-based rate limits.
 */

export type TaskStatus = "pending" | "running" | "completed" | "failed" | "cancelled"

export interface BackgroundTask {
  id: string
  sessionId: string
  status: TaskStatus
  output: unknown
  error: string | null
  startedAt: number | null
  completedAt: number | null
  provider: string
  retries: number
  maxRetries: number
  taskFn: () => Promise<unknown>
}

type TaskCheckFn = (task: BackgroundTask) => Promise<{ done: boolean; output?: unknown; error?: string }>

const DEFAULT_POLL_INTERVAL_MS = 2000
const AUTO_CLEANUP_MS = 5 * 60 * 1000

const DEFAULT_CONCURRENCY_LIMITS: Record<string, number> = {
  anthropic: 3,
  openai: 5,
  google: 5,
  "opencode-go": 3,
}
const DEFAULT_OTHER_LIMIT = 5

function extractProviderKey(provider: string): string {
  return provider.includes("/") ? provider.split("/")[0] : provider
}

export class BackgroundManager {
  tasks: Map<string, BackgroundTask>
  concurrencyLimits: Map<string, number>
  pollIntervals: Map<string, NodeJS.Timeout>
  private cleanupTimers: Map<string, NodeJS.Timeout>
  private pendingQueue: Map<string, string[]>

  constructor() {
    this.tasks = new Map()
    this.concurrencyLimits = new Map()
    this.pollIntervals = new Map()
    this.cleanupTimers = new Map()
    this.pendingQueue = new Map()

    for (const [provider, limit] of Object.entries(DEFAULT_CONCURRENCY_LIMITS)) {
      this.concurrencyLimits.set(provider, limit)
    }
  }

  create(sessionId: string, provider: string, taskFn: () => Promise<unknown>, maxRetries = 3): string {
    const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    const task: BackgroundTask = {
      id,
      sessionId,
      status: "pending",
      output: null,
      error: null,
      startedAt: null,
      completedAt: null,
      provider,
      retries: 0,
      maxRetries,
      taskFn,
    }

    this.tasks.set(id, task)

    if (!this.pendingQueue.has(provider)) {
      this.pendingQueue.set(provider, [])
    }

    return id
  }

  start(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    const providerKey = extractProviderKey(task.provider)
    const limit = this.concurrencyLimits.get(providerKey) ?? DEFAULT_OTHER_LIMIT
    const activeCount = this.getActiveCount(task.provider)

    if (activeCount >= limit) {
      const queue = this.pendingQueue.get(task.provider) ?? []
      queue.push(taskId)
      this.pendingQueue.set(task.provider, queue)
      return true
    }

    return this.executeTask(taskId)
  }

  private executeTask(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task || task.status === "cancelled") return false

    task.status = "running"
    task.startedAt = Date.now()
    task.error = null

    task
      .taskFn()
      .then((output) => {
        if (task.status === "cancelled") return
        task.status = "completed"
        task.output = output
        task.completedAt = Date.now()
        this.scheduleCleanup(taskId)
        this.processQueue(task.provider)
      })
      .catch((err) => {
        if (task.status === "cancelled") return
        const errorMessage = err instanceof Error ? err.message : String(err)

        if (task.retries < task.maxRetries) {
          task.retries++
          task.status = "pending"
          task.startedAt = null
          setTimeout(() => this.start(taskId), 1000 * task.retries)
        } else {
          task.status = "failed"
          task.error = errorMessage
          task.completedAt = Date.now()
          this.scheduleCleanup(taskId)
          this.processQueue(task.provider)
        }
      })

    return true
  }

  private processQueue(provider: string): void {
    const queue = this.pendingQueue.get(provider)
    if (!queue || queue.length === 0) return

    const limit = this.concurrencyLimits.get(extractProviderKey(provider)) ?? DEFAULT_OTHER_LIMIT
    const activeCount = this.getActiveCount(provider)

    while (queue.length > 0 && activeCount < limit) {
      const nextId = queue.shift()!
      if (this.tasks.has(nextId)) {
        this.executeTask(nextId)
      }
    }

    if (queue.length === 0) {
      this.pendingQueue.delete(provider)
    }
  }

  cancel(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false

    const queue = this.pendingQueue.get(task.provider)
    if (queue) {
      const idx = queue.indexOf(taskId)
      if (idx !== -1) {
        queue.splice(idx, 1)
        if (queue.length === 0) this.pendingQueue.delete(task.provider)
      }
    }

    const interval = this.pollIntervals.get(taskId)
    if (interval) {
      clearInterval(interval)
      this.pollIntervals.delete(taskId)
    }

    const cleanupTimer = this.cleanupTimers.get(taskId)
    if (cleanupTimer) {
      clearTimeout(cleanupTimer)
      this.cleanupTimers.delete(taskId)
    }

    task.status = "cancelled"
    task.completedAt = Date.now()
    return true
  }

  getStatus(taskId: string): { status: TaskStatus; output: unknown; error: string | null } | null {
    const task = this.tasks.get(taskId)
    if (!task) return null

    return {
      status: task.status,
      output: task.output,
      error: task.error,
    }
  }

  getSessionTasks(sessionId: string): BackgroundTask[] {
    const result: BackgroundTask[] = []
    for (const task of this.tasks.values()) {
      if (task.sessionId === sessionId) {
        result.push(task)
      }
    }
    return result
  }

  getActiveCount(provider: string): number {
    let count = 0
    for (const task of this.tasks.values()) {
      if (task.provider === provider && task.status === "running") {
        count++
      }
    }
    return count
  }

  poll(taskId: string, checkFn: TaskCheckFn): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    const existing = this.pollIntervals.get(taskId)
    if (existing) clearInterval(existing)

    const interval = setInterval(async () => {
      const currentTask = this.tasks.get(taskId)
      if (!currentTask || currentTask.status === "completed" || currentTask.status === "failed" || currentTask.status === "cancelled") {
        clearInterval(interval)
        this.pollIntervals.delete(taskId)
        return
      }

      try {
        const result = await checkFn(currentTask)
        if (result.done) {
          currentTask.status = "completed"
          currentTask.output = result.output ?? currentTask.output
          currentTask.completedAt = Date.now()
          clearInterval(interval)
          this.pollIntervals.delete(taskId)
          this.scheduleCleanup(taskId)
          this.processQueue(currentTask.provider)
        } else if (result.error) {
          currentTask.error = result.error
          if (currentTask.retries < currentTask.maxRetries) {
            currentTask.retries++
          } else {
            currentTask.status = "failed"
            currentTask.completedAt = Date.now()
            clearInterval(interval)
            this.pollIntervals.delete(taskId)
            this.scheduleCleanup(taskId)
            this.processQueue(currentTask.provider)
          }
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err)
        currentTask.error = errorMessage
        if (currentTask.retries >= currentTask.maxRetries) {
          currentTask.status = "failed"
          currentTask.completedAt = Date.now()
          clearInterval(interval)
          this.pollIntervals.delete(taskId)
          this.scheduleCleanup(taskId)
          this.processQueue(currentTask.provider)
        }
      }
    }, DEFAULT_POLL_INTERVAL_MS)

    this.pollIntervals.set(taskId, interval)
  }

  setConcurrencyLimit(provider: string, limit: number): void {
    this.concurrencyLimits.set(provider, limit)
    this.processQueue(provider)
  }

  private scheduleCleanup(taskId: string): void {
    const existing = this.cleanupTimers.get(taskId)
    if (existing) clearTimeout(existing)

    const timer = setTimeout(() => {
      this.pollIntervals.delete(taskId)
      this.tasks.delete(taskId)
      this.cleanupTimers.delete(taskId)
    }, AUTO_CLEANUP_MS)

    this.cleanupTimers.set(taskId, timer)
  }

  dispose(): void {
    for (const interval of this.pollIntervals.values()) {
      clearInterval(interval)
    }
    for (const timer of this.cleanupTimers.values()) {
      clearTimeout(timer)
    }
    this.pollIntervals.clear()
    this.cleanupTimers.clear()
    this.tasks.clear()
    this.pendingQueue.clear()
  }
}

let _instance: BackgroundManager | null = null

export function createBackgroundManager(): BackgroundManager {
  if (!_instance) {
    _instance = new BackgroundManager()
  }
  return _instance
}
