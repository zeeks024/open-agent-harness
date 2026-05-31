import { getBuiltinMCPs, getMCPConfig, type MCPConfig } from "../mcp"

export type MCPTransportType = "stdio" | "http" | "sse"
export type MCPState = "stopped" | "starting" | "running" | "stopping" | "error"

export interface SkillMCPDefinition {
  id: string
  name: string
  transport: MCPTransportType
  command?: string
  args?: string[]
  baseUrl?: string
  env?: Record<string, string>
  timeout?: number
  skills: string[]
}

export interface MCPInstance {
  definition: SkillMCPDefinition
  state: MCPState
  startedAt: number | null
  error: string | null
  pid: number | null
  lastUsed: number
  refCount: number
}

export interface MCPLifecycleEvent {
  type: "start" | "stop" | "error" | "reuse"
  mcpId: string
  timestamp: number
  detail?: string
}

const DEFAULT_TIMEOUT = 30_000
const MAX_IDLE_REFCOUNT = 0
const MAX_INSTANCES = 10

export class SkillMcpManager {
  private instances: Map<string, MCPInstance>
  private registry: Map<string, SkillMCPDefinition>
  private eventLog: MCPLifecycleEvent[]
  private maxInstances: number

  constructor(options?: { maxInstances?: number }) {
    this.instances = new Map()
    this.registry = new Map()
    this.eventLog = []
    this.maxInstances = options?.maxInstances ?? MAX_INSTANCES
    this.registerBuiltins()
  }

  private registerBuiltins(): void {
    const builtins = getBuiltinMCPs()
    for (const mc of builtins) {
      this.register({
        id: mc.name,
        name: mc.name,
        transport: (mc.transport as MCPTransportType) || "http",
        baseUrl: mc.baseUrl,
        skills: [],
      })
    }
  }

  register(definition: SkillMCPDefinition): void {
    this.registry.set(definition.id, definition)
  }

  unregister(mcpId: string): boolean {
    const def = this.registry.get(mcpId)
    if (!def) return false

    const instance = this.instances.get(mcpId)
    if (instance && instance.state === "running") {
      this.stop(mcpId)
    }
    this.instances.delete(mcpId)
    this.registry.delete(mcpId)
    return true
  }

  async acquire(mcpId: string, requestingSkill: string): Promise<MCPInstance> {
    const definition = this.registry.get(mcpId)
    if (!definition) {
      throw new Error(`MCP not registered: ${mcpId}`)
    }

    if (!definition.skills.includes(requestingSkill) && definition.skills.length > 0) {
      throw new Error(`Skill "${requestingSkill}" not authorized for MCP "${mcpId}"`)
    }

    const existing = this.instances.get(mcpId)
    if (existing && existing.state === "running") {
      existing.refCount++
      existing.lastUsed = Date.now()
      this.logEvent("reuse", mcpId, `Ref count: ${existing.refCount}`)
      return existing
    }

    if (this.instances.size >= this.maxInstances) {
      this.evictIdle()
    }

    return this.startInstance(definition)
  }

  release(mcpId: string): void {
    const instance = this.instances.get(mcpId)
    if (!instance) return

    instance.refCount = Math.max(0, instance.refCount - 1)
    instance.lastUsed = Date.now()

    if (instance.refCount === 0 && instance.state === "running") {
      this.stop(mcpId)
    }
  }

  private async startInstance(definition: SkillMCPDefinition): Promise<MCPInstance> {
    const now = Date.now()
    const instance: MCPInstance = {
      definition,
      state: "starting",
      startedAt: null,
      error: null,
      pid: null,
      lastUsed: now,
      refCount: 1,
    }
    this.instances.set(definition.id, instance)
    this.logEvent("start", definition.id, `Transport: ${definition.transport}`)

    try {
      const timeout = definition.timeout ?? DEFAULT_TIMEOUT

      if (definition.transport === "stdio" && definition.command) {
        instance.pid = this.spawnStdio(definition)
      }

      instance.state = "running"
      instance.startedAt = Date.now()
      instance.error = null
    } catch (err) {
      instance.state = "error"
      instance.error = err instanceof Error ? err.message : String(err)
      this.logEvent("error", definition.id, instance.error)
      throw new Error(`Failed to start MCP "${definition.id}": ${instance.error}`)
    }

    return instance
  }

  stop(mcpId: string): boolean {
    const instance = this.instances.get(mcpId)
    if (!instance || instance.state !== "running") return false

    instance.state = "stopping"
    this.logEvent("stop", mcpId, `Uptime: ${instance.startedAt ? Date.now() - instance.startedAt : 0}ms`)

    if (instance.pid) {
      try {
        process.kill(instance.pid, "SIGTERM")
      } catch {
        // Process already exited
      }
    }

    instance.state = "stopped"
    instance.pid = null
    instance.startedAt = null
    return true
  }

  stopAll(): void {
    for (const mcpId of Array.from(this.instances.keys())) {
      this.stop(mcpId)
    }
    this.instances.clear()
  }

  getInstance(mcpId: string): MCPInstance | null {
    return this.instances.get(mcpId) ?? null
  }

  getRegistry(): Map<string, SkillMCPDefinition> {
    return new Map(this.registry)
  }

  getActiveInstances(): MCPInstance[] {
    return Array.from(this.instances.values()).filter((i) => i.state === "running")
  }

  getEventLog(limit?: number): MCPLifecycleEvent[] {
    const n = limit ?? 50
    return this.eventLog.slice(-n)
  }

  getStatus(): {
    registered: number
    active: number
    errors: number
    instances: Array<{ id: string; state: MCPState; refCount: number; skill: string }>
  } {
    return {
      registered: this.registry.size,
      active: this.getActiveInstances().length,
      errors: Array.from(this.instances.values()).filter((i) => i.state === "error").length,
      instances: Array.from(this.instances.values()).map((i) => ({
        id: i.definition.id,
        state: i.state,
        refCount: i.refCount,
        skill: i.definition.skills[0] ?? "builtin",
      })),
    }
  }

  private spawnStdio(definition: SkillMCPDefinition): number | null {
    if (!definition.command) return null

    try {
      const { spawn } = require("child_process")
      const child = spawn(definition.command, definition.args ?? [], {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ...definition.env },
        detached: false,
      })

      child.on("error", (err: Error) => {
        const instance = this.instances.get(definition.id)
        if (instance) {
          instance.state = "error"
          instance.error = err.message
          this.logEvent("error", definition.id, err.message)
        }
      })

      return child.pid
    } catch {
      return null
    }
  }

  private evictIdle(): void {
    const running = Array.from(this.instances.values())
      .filter((i) => i.state === "running" && i.refCount === 0)
      .sort((a, b) => a.lastUsed - b.lastUsed)

    if (running.length > 0) {
      this.stop(running[0].definition.id)
      this.instances.delete(running[0].definition.id)
    }
  }

  private logEvent(type: MCPLifecycleEvent["type"], mcpId: string, detail?: string): void {
    this.eventLog.push({
      type,
      mcpId,
      timestamp: Date.now(),
      detail,
    })
  }
}

export function createSkillMcpManager(options?: { maxInstances?: number }): SkillMcpManager {
  return new SkillMcpManager(options)
}
