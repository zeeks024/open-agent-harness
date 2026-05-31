export type TeamMemberStatus = "idle" | "working" | "verifying" | "failed" | "done"
export type TeamTaskStatus = "pending" | "in_progress" | "completed" | "failed" | "blocked"
export type TeamPhase = "plan" | "prd" | "exec" | "verify" | "fix" | "done"

export interface TeamMember {
  id: string
  name: string
  category: string
  status: TeamMemberStatus
  currentTask: string | null
  completedTasks: number
  startedAt: number
}

export interface TeamTask {
  id: string
  content: string
  status: TeamTaskStatus
  assignedTo: string | null
  result: string | null
  error: string | null
}

export interface TeamState {
  id: string
  name: string
  lead: string
  members: TeamMember[]
  tasks: TeamTask[]
  phase: TeamPhase
  createdAt: number
  updatedAt: number
}

export interface TaskProgress {
  total: number
  pending: number
  inProgress: number
  completed: number
  failed: number
  blocked: number
}

const PHASE_ORDER: TeamPhase[] = ["plan", "prd", "exec", "verify", "fix", "done"]

function nextPhase(current: TeamPhase): TeamPhase | null {
  const idx = PHASE_ORDER.indexOf(current)
  if (idx === -1 || idx >= PHASE_ORDER.length - 1) return null
  return PHASE_ORDER[idx + 1]
}

export class TeamMode {
  teams: Map<string, TeamState>

  constructor() {
    this.teams = new Map()
  }

  createTeam(sessionId: string, name: string, memberCount: number, category: string): string {
    const teamId = `team-${sessionId}-${name}`
    const now = Date.now()

    const members: TeamMember[] = []
    for (let i = 0; i < memberCount; i++) {
      members.push({
        id: `${teamId}-member-${i}`,
        name: `${name}-member-${i}`,
        category,
        status: "idle",
        currentTask: null,
        completedTasks: 0,
        startedAt: now,
      })
    }

    this.teams.set(teamId, {
      id: teamId,
      name,
      lead: sessionId,
      members,
      tasks: [],
      phase: "plan",
      createdAt: now,
      updatedAt: now,
    })

    return teamId
  }

  addTasks(teamId: string, tasks: string[]): string[] {
    const team = this.teams.get(teamId)
    if (!team) {
      throw new Error(`Team not found: ${teamId}`)
    }

    const now = Date.now()
    const startIdx = team.tasks.length
    const addedIds: string[] = []

    for (let i = 0; i < tasks.length; i++) {
      const taskId = `${teamId}-task-${startIdx + i}`
      team.tasks.push({
        id: taskId,
        content: tasks[i],
        status: "pending",
        assignedTo: null,
        result: null,
        error: null,
      })
      addedIds.push(taskId)
    }

    team.updatedAt = now
    return addedIds
  }

  assignNextTask(memberId: string): TeamTask | null {
    const team = this.findTeamByMember(memberId)
    if (!team) return null

    const member = team.members.find((m) => m.id === memberId)
    if (!member || member.status !== "idle") return null

    const nextTask = team.tasks.find((t) => t.status === "pending")
    if (!nextTask) return null

    const now = Date.now()
    nextTask.status = "in_progress"
    nextTask.assignedTo = memberId
    member.status = "working"
    member.currentTask = nextTask.id
    team.updatedAt = now

    return nextTask
  }

  completeTask(memberId: string, result: string): boolean {
    const team = this.findTeamByMember(memberId)
    if (!team) return false

    const member = team.members.find((m) => m.id === memberId)
    if (!member || !member.currentTask) return false

    const task = team.tasks.find((t) => t.id === member.currentTask)
    if (!task) return false

    const now = Date.now()
    task.status = "completed"
    task.result = result
    task.assignedTo = null
    member.status = "idle"
    member.currentTask = null
    member.completedTasks++
    team.updatedAt = now

    return true
  }

  failTask(memberId: string, error: string): boolean {
    const team = this.findTeamByMember(memberId)
    if (!team) return false

    const member = team.members.find((m) => m.id === memberId)
    if (!member || !member.currentTask) return false

    const task = team.tasks.find((t) => t.id === member.currentTask)
    if (!task) return false

    const now = Date.now()
    task.status = "failed"
    task.error = error
    task.assignedTo = null
    member.status = "idle"
    member.currentTask = null
    team.updatedAt = now

    return true
  }

  getTeamStatus(teamId: string): TeamState | null {
    return this.teams.get(teamId) ?? null
  }

  getMemberStatus(memberId: string): TeamMember | null {
    const team = this.findTeamByMember(memberId)
    if (!team) return null
    return team.members.find((m) => m.id === memberId) ?? null
  }

  advancePhase(teamId: string): { success: boolean; phase: TeamPhase | null; reason?: string } {
    const team = this.teams.get(teamId)
    if (!team) {
      return { success: false, phase: null, reason: "Team not found" }
    }

    if (team.phase === "done") {
      return { success: false, phase: "done", reason: "Team is already in terminal phase" }
    }

    const next = nextPhase(team.phase)
    if (!next) {
      return { success: false, phase: null, reason: "No next phase available" }
    }

    if (team.phase === "exec" && next === "verify") {
      const hasIncomplete = team.tasks.some(
        (t) => t.status === "pending" || t.status === "in_progress"
      )
      if (hasIncomplete) {
        return {
          success: false,
          phase: team.phase,
          reason: "Cannot advance to verify: incomplete tasks remain",
        }
      }
    }

    if (team.phase === "verify") {
      const hasFailures = team.tasks.some((t) => t.status === "failed")
      if (!hasFailures) {
        team.phase = "done"
        team.updatedAt = Date.now()
        return { success: true, phase: "done" }
      }
      for (const task of team.tasks) {
        if (task.status === "failed") {
          task.status = "pending"
          task.error = null
          task.assignedTo = null
          task.result = null
        }
      }
    }

    if (team.phase === "verify" && next === "done") {
      const hasFailures = team.tasks.some((t) => t.status === "failed")
      if (hasFailures) {
        team.phase = "fix"
        team.updatedAt = Date.now()
        return { success: true, phase: "fix" }
      }
    }

    team.phase = next
    team.updatedAt = Date.now()
    return { success: true, phase: next }
  }

  getTaskProgress(teamId: string): TaskProgress | null {
    const team = this.teams.get(teamId)
    if (!team) return null

    const progress: TaskProgress = {
      total: team.tasks.length,
      pending: 0,
      inProgress: 0,
      completed: 0,
      failed: 0,
      blocked: 0,
    }

    for (const task of team.tasks) {
      switch (task.status) {
        case "pending":
          progress.pending++
          break
        case "in_progress":
          progress.inProgress++
          break
        case "completed":
          progress.completed++
          break
        case "failed":
          progress.failed++
          break
        case "blocked":
          progress.blocked++
          break
      }
    }

    return progress
  }

  shutdown(teamId: string): boolean {
    const team = this.teams.get(teamId)
    if (!team) return false

    for (const task of team.tasks) {
      if (task.status === "pending" || task.status === "in_progress") {
        task.status = "blocked"
      }
    }

    for (const member of team.members) {
      member.status = "done"
      member.currentTask = null
    }

    team.phase = "done"
    team.updatedAt = Date.now()
    return true
  }

  private findTeamByMember(memberId: string): TeamState | null {
    for (const team of this.teams.values()) {
      if (team.members.some((m) => m.id === memberId)) {
        return team
      }
    }
    return null
  }
}

export function createTeamMode(): TeamMode {
  return new TeamMode()
}
