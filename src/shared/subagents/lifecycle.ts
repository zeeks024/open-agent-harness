import type { SubagentDefinition } from "./definitions"

export type SubagentStatus = "pending" | "running" | "completed" | "failed" | "cancelled"

export interface SubagentInstance {
  id: string
  name: string
  definition: SubagentDefinition
  goal: string
  status: SubagentStatus
  startedAt: number
  completedAt: number | null
  iterations: number
  output: string | null
  error: string | null
  parentId: string | null
}

const instances: Map<string, SubagentInstance[]> = new Map()

function getSessionInstances(sessionId: string): SubagentInstance[] {
  if (!instances.has(sessionId)) {
    instances.set(sessionId, [])
  }
  return instances.get(sessionId)!
}

let idCounter = 0

export function spawnSubagent(
  sessionId: string,
  definition: SubagentDefinition,
  goal: string,
  parentId: string | null = null
): SubagentInstance {
  const sessionInstances = getSessionInstances(sessionId)
  const instance: SubagentInstance = {
    id: `sub-${++idCounter}`,
    name: definition.name,
    definition,
    goal,
    status: "pending",
    startedAt: Date.now(),
    completedAt: null,
    iterations: 0,
    output: null,
    error: null,
    parentId,
  }
  sessionInstances.push(instance)
  return instance
}

export function startSubagent(sessionId: string, subagentId: string) {
  const sessionInstances = getSessionInstances(sessionId)
  const instance = sessionInstances.find((i) => i.id === subagentId)
  if (instance) {
    instance.status = "running"
    instance.startedAt = Date.now()
  }
}

export function completeSubagent(sessionId: string, subagentId: string, output: string) {
  const sessionInstances = getSessionInstances(sessionId)
  const instance = sessionInstances.find((i) => i.id === subagentId)
  if (instance) {
    instance.status = "completed"
    instance.completedAt = Date.now()
    instance.output = output
  }
}

export function failSubagent(sessionId: string, subagentId: string, error: string) {
  const sessionInstances = getSessionInstances(sessionId)
  const instance = sessionInstances.find((i) => i.id === subagentId)
  if (instance) {
    instance.status = "failed"
    instance.completedAt = Date.now()
    instance.error = error
  }
}

export function cancelSubagent(sessionId: string, subagentId: string) {
  const sessionInstances = getSessionInstances(sessionId)
  const instance = sessionInstances.find((i) => i.id === subagentId)
  if (instance) {
    instance.status = "cancelled"
    instance.completedAt = Date.now()
  }
}

export function incrementSubagentIteration(sessionId: string, subagentId: string) {
  const sessionInstances = getSessionInstances(sessionId)
  const instance = sessionInstances.find((i) => i.id === subagentId)
  if (instance) {
    instance.iterations++
  }
}

export function getSubagentInstance(sessionId: string, subagentId: string): SubagentInstance | undefined {
  const sessionInstances = getSessionInstances(sessionId)
  return sessionInstances.find((i) => i.id === subagentId)
}

export function getActiveSubagents(sessionId: string): SubagentInstance[] {
  const sessionInstances = getSessionInstances(sessionId)
  return sessionInstances.filter((i) => i.status === "running" || i.status === "pending")
}

export function getCompletedSubagents(sessionId: string): SubagentInstance[] {
  const sessionInstances = getSessionInstances(sessionId)
  return sessionInstances.filter((i) => i.status === "completed")
}

export function getFailedSubagents(sessionId: string): SubagentInstance[] {
  const sessionInstances = getSessionInstances(sessionId)
  return sessionInstances.filter((i) => i.status === "failed")
}

export function getSessionSubagentSummary(sessionId: string) {
  const sessionInstances = getSessionInstances(sessionId)
  return {
    total: sessionInstances.length,
    running: sessionInstances.filter((i) => i.status === "running").length,
    completed: sessionInstances.filter((i) => i.status === "completed").length,
    failed: sessionInstances.filter((i) => i.status === "failed").length,
    cancelled: sessionInstances.filter((i) => i.status === "cancelled").length,
  }
}
