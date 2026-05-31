import { spawn } from "bun"

export interface TmuxSession {
  id: string
  name: string
  sessionId: string
  paneId: string
  status: "active" | "closed" | "error"
  createdAt: number
  lastActivity: number
  command: string | null
  isRepl: boolean
}

export interface TmuxSessionOptions {
  name?: string
  isRepl?: boolean
  command?: string
}

export interface TmuxResult {
  sessionId: string
  paneId: string
  tmuxSessionName: string
}

export interface TmuxOutput {
  output: string
  lines: number
}

export interface TmuxSessionInfo {
  session: TmuxSession
  tmuxSessionName: string
}

export interface TmuxListEntry {
  sessionId: string
  name: string
  tmuxSessionName: string
  status: string
  isRepl: boolean
  command: string | null
  createdAt: number
  lastActivity: number
}

export class TmuxSessionManager {
  sessions: Map<string, TmuxSession>
  sessionCounter: number
  private cleanupInterval: ReturnType<typeof setInterval> | null

  constructor() {
    this.sessions = new Map()
    this.sessionCounter = 0
    this.cleanupInterval = null
  }

  async isTmuxAvailable(): Promise<boolean> {
    try {
      const result = await execTmux("-V")
      return result.exitCode === 0
    } catch {
      return false
    }
  }

  async createSession(
    sessionId: string,
    options?: TmuxSessionOptions,
  ): Promise<TmuxResult | { error: string }> {
    const tmuxReady = await this.isTmuxAvailable()
    if (!tmuxReady) {
      return { error: "tmux is not installed or not accessible" }
    }

    this.sessionCounter++
    const tmuxSessionName = options?.name ?? `oah-session-${this.sessionCounter}`
    const isRepl = options?.isRepl ?? false
    const command = options?.command ?? null

    try {
      const tmuxCmd = isRepl && command
        ? `new-session -d -s ${tmuxSessionName} ${command}`
        : `new-session -d -s ${tmuxSessionName}`

      const result = await execTmux(tmuxCmd)
      if (result.exitCode !== 0) {
        return { error: `Failed to create tmux session: ${result.stderr.trim()}` }
      }

      const paneId = `${tmuxSessionName}.0`
      const now = Date.now()

      const session: TmuxSession = {
        id: `${sessionId}-${tmuxSessionName}`,
        name: tmuxSessionName,
        sessionId,
        paneId,
        status: "active",
        createdAt: now,
        lastActivity: now,
        command,
        isRepl,
      }

      this.sessions.set(tmuxSessionName, session)

      return { sessionId, paneId, tmuxSessionName }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { error: `Failed to create tmux session: ${message}` }
    }
  }

  async sendInput(
    tmuxSessionName: string,
    input: string,
  ): Promise<{ success: boolean; error?: string }> {
    const session = this.sessions.get(tmuxSessionName)
    if (!session) {
      return { success: false, error: `Session "${tmuxSessionName}" not found` }
    }

    if (session.status !== "active") {
      return { success: false, error: `Session "${tmuxSessionName}" is ${session.status}` }
    }

    try {
      const escapedInput = input.replace(/"/g, '\\"').replace(/`/g, "\\`").replace(/\$/g, "\\$")
      const result = await execTmux(`send-keys -t ${tmuxSessionName} "${escapedInput}" Enter`)

      if (result.exitCode !== 0) {
        return { success: false, error: `Failed to send input: ${result.stderr.trim()}` }
      }

      session.lastActivity = Date.now()
      return { success: true }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, error: `Failed to send input: ${message}` }
    }
  }

  async captureOutput(
    tmuxSessionName: string,
    lines: number = 50,
  ): Promise<TmuxOutput | { error: string }> {
    const session = this.sessions.get(tmuxSessionName)
    if (!session) {
      return { error: `Session "${tmuxSessionName}" not found` }
    }

    if (session.status !== "active") {
      return { error: `Session "${tmuxSessionName}" is ${session.status}` }
    }

    try {
      const result = await execTmux(`capture-pane -t ${tmuxSessionName} -p -e`)
      if (result.exitCode !== 0) {
        return { error: `Failed to capture output: ${result.stderr.trim()}` }
      }

      const allLines = result.stdout.split("\n")
      const capturedLines = allLines.slice(-lines)
      session.lastActivity = Date.now()

      return { output: capturedLines.join("\n"), lines: capturedLines.length }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { error: `Failed to capture output: ${message}` }
    }
  }

  async killSession(tmuxSessionName: string): Promise<{ success: boolean; error?: string }> {
    const session = this.sessions.get(tmuxSessionName)
    if (!session) {
      return { success: false, error: `Session "${tmuxSessionName}" not found` }
    }

    try {
      const result = await execTmux(`kill-session -t ${tmuxSessionName}`)
      if (result.exitCode !== 0) {
        return { success: false, error: `Failed to kill session: ${result.stderr.trim()}` }
      }

      session.status = "closed"
      this.sessions.delete(tmuxSessionName)
      return { success: true }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, error: `Failed to kill session: ${message}` }
    }
  }

  listSessions(): TmuxListEntry[] {
    const entries: TmuxListEntry[] = []

    for (const [tmuxSessionName, session] of this.sessions) {
      entries.push({
        sessionId: session.sessionId,
        name: session.name,
        tmuxSessionName,
        status: session.status,
        isRepl: session.isRepl,
        command: session.command,
        createdAt: session.createdAt,
        lastActivity: session.lastActivity,
      })
    }

    return entries
  }

  getSessionInfo(tmuxSessionName: string): TmuxSessionInfo | { error: string } {
    const session = this.sessions.get(tmuxSessionName)
    if (!session) {
      return { error: `Session "${tmuxSessionName}" not found` }
    }

    return { session, tmuxSessionName }
  }

  autoCleanup(): string[] {
    const cleanedUp: string[] = []
    const thirtyMinutesMs = 30 * 60 * 1000
    const now = Date.now()

    for (const [tmuxSessionName, session] of this.sessions) {
      if (
        session.status === "active" &&
        now - session.lastActivity > thirtyMinutesMs
      ) {
        session.status = "error"
        cleanedUp.push(tmuxSessionName)
      }
    }

    return cleanedUp
  }

  startAutoCleanup(intervalMs: number = 5 * 60 * 1000): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
    }

    this.cleanupInterval = setInterval(() => {
      const cleaned = this.autoCleanup()
      if (cleaned.length > 0) {
        console.log(`[TmuxSessionManager] Auto-cleaned ${cleaned.length} inactive sessions: ${cleaned.join(", ")}`)
      }
    }, intervalMs)
  }

  stopAutoCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
      this.cleanupInterval = null
    }
  }
}

export async function execTmux(
  cmd: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const args = cmd.split(" ").filter(Boolean)
    const proc = spawn(["tmux", ...args], {
      stdout: "pipe",
      stderr: "pipe",
    })

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ])

    const exitCode = await proc.exited

    return { stdout, stderr, exitCode }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return { stdout: "", stderr: message, exitCode: 1 }
  }
}

export function createTmuxSessionManager(): TmuxSessionManager {
  return new TmuxSessionManager()
}
