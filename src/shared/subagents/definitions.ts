export type AgentRole = "orchestrator" | "researcher" | "implementer" | "reviewer" | "specialist"

export type AgentCategory =
  | "visual-engineering"
  | "artistry"
  | "ultrabrain"
  | "deep"
  | "quick"
  | "unspecified-low"
  | "unspecified-high"
  | "writing"

export interface SubagentDefinition {
  name: string
  role: AgentRole
  category: AgentCategory
  description: string
  systemPrompt: string
  allowedTools: string[]
  forbiddenTools: string[]
  maxIterations: number
  requiresVerification: boolean
  canDelegate: boolean
  delegateTargets: string[]
  modelHint: string
}

export const SUBAGENTS: Record<string, SubagentDefinition> = {
  nexus: {
    name: "Nexus",
    role: "orchestrator",
    category: "deep",
    description: "Main orchestrator - plans, delegates to specialists, drives tasks to completion",
    systemPrompt: `.opencode/skills/nexus/SKILL.md`,
    allowedTools: ["bash", "read", "write", "edit", "glob", "grep", "task", "todowrite", "lsp_diagnostics", "ast_grep_search", "ast_grep_replace"],
    forbiddenTools: [],
    maxIterations: 50,
    requiresVerification: false,
    canDelegate: true,
    delegateTargets: ["quasar", "pulsar", "nova", "nebula", "orbit", "metis", "momus", "artistry", "ultrabrain", "deep", "quick", "unspecified-high", "writing"],
    modelHint: "nexus",
  },

  quasar: {
    name: "Quasar",
    role: "reviewer",
    category: "ultrabrain",
    description: "High-IQ reasoning for architecture decisions and hard debugging",
    systemPrompt: `.opencode/skills/quasar/SKILL.md`,
    allowedTools: ["read", "glob", "grep", "ast_grep_search", "lsp_diagnostics"],
    forbiddenTools: ["bash", "write", "edit", "task"],
    maxIterations: 10,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "quasar",
  },

  pulsar: {
    name: "Pulsar",
    role: "researcher",
    category: "quick",
    description: "Contextual grep for codebase exploration - finds patterns, structure, existing code",
    systemPrompt: `.opencode/skills/pulsar/SKILL.md`,
    allowedTools: ["read", "glob", "grep", "ast_grep_search"],
    forbiddenTools: ["bash", "write", "edit", "task"],
    maxIterations: 15,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "pulsar",
  },

  nova: {
    name: "Nova",
    role: "researcher",
    category: "quick",
    description: "External reference lookup - searches docs, OSS, web for implementation examples",
    systemPrompt: `.opencode/skills/nova/SKILL.md`,
    allowedTools: ["read", "grep", "websearch", "context7"],
    forbiddenTools: ["bash", "write", "edit", "task"],
    maxIterations: 15,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "nova",
  },

  nebula: {
    name: "Nebula",
    role: "implementer",
    category: "visual-engineering",
    description: "Frontend, UI/UX, design, styling, animation specialist",
    systemPrompt: `.opencode/skills/nebula/SKILL.md`,
    allowedTools: ["bash", "read", "write", "edit", "glob", "grep", "lsp_diagnostics"],
    forbiddenTools: ["task"],
    maxIterations: 30,
    requiresVerification: true,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "nexus",
  },

  orbit: {
    name: "Orbit",
    role: "specialist",
    category: "quick",
    description: "Atomic commits, rebase surgery, history search (blame, bisect, log -S)",
    systemPrompt: `.opencode/skills/orbit/SKILL.md`,
    allowedTools: ["bash", "read", "glob", "grep"],
    forbiddenTools: ["write", "edit", "task"],
    maxIterations: 10,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "pulsar",
  },

  metis: {
    name: "Metis",
    role: "reviewer",
    category: "ultrabrain",
    description: "Pre-planning consultant - analyzes requests to identify hidden intentions, ambiguities, and AI failure points",
    systemPrompt: `.opencode/skills/metis/SKILL.md`,
    allowedTools: ["read", "glob", "grep", "ast_grep_search"],
    forbiddenTools: ["bash", "write", "edit", "task"],
    maxIterations: 10,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "quasar",
  },

  momus: {
    name: "Momus",
    role: "reviewer",
    category: "ultrabrain",
    description: "Expert reviewer for evaluating work plans against rigorous clarity, verifiability, and completeness standards",
    systemPrompt: `.opencode/skills/momus/SKILL.md`,
    allowedTools: ["read", "glob", "grep", "ast_grep_search", "lsp_diagnostics"],
    forbiddenTools: ["bash", "write", "edit", "task"],
    maxIterations: 10,
    requiresVerification: false,
    canDelegate: false,
    delegateTargets: [],
    modelHint: "quasar",
  },
}

export function getSubagent(name: string): SubagentDefinition | undefined {
  return SUBAGENTS[name]
}

export function getAllSubagents(): SubagentDefinition[] {
  return Object.values(SUBAGENTS)
}

export function getSubagentsByRole(role: AgentRole): SubagentDefinition[] {
  return Object.values(SUBAGENTS).filter((a) => a.role === role)
}

export function getSubagentsByCategory(category: AgentCategory): SubagentDefinition[] {
  return Object.values(SUBAGENTS).filter((a) => a.category === category)
}

export function canDelegate(from: string, to: string): boolean {
  const source = SUBAGENTS[from]
  if (!source || !source.canDelegate) return false
  return source.delegateTargets.includes(to)
}

export function getDelegationChain(agent: string): string[] {
  const def = SUBAGENTS[agent]
  if (!def || !def.canDelegate) return []
  return def.delegateTargets
}
