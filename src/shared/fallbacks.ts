export interface FallbackEntry {
  model: string
  provider: string
  variant?: string
}

export interface ModelFallback {
  agent: string
  chain: FallbackEntry[]
  getBest(availableProviders: string[]): string
}

export type ModelFamily =
  | "claude"
  | "gpt"
  | "gemini"
  | "minimax"
  | "qwen"
  | "glm"
  | "kimi"
  | "grok"
  | "unknown"

export const MODEL_FAMILIES: Record<string, ModelFamily> = {
  // Claude family
  "claude-opus-4-7": "claude",
  "claude-sonnet-4-6": "claude",
  "claude-sonnet-4": "claude",
  "claude-opus-4": "claude",
  "claude-3-5-sonnet": "claude",
  "claude-3-opus": "claude",

  // GPT family
  "gpt-5.5": "gpt",
  "gpt-5.4-mini": "gpt",
  "gpt-5.4": "gpt",
  "gpt-5": "gpt",
  "gpt-4.1": "gpt",
  "gpt-4o": "gpt",
  "gpt-4-turbo": "gpt",

  // Gemini family
  "gemini-3.1-pro": "gemini",
  "gemini-2.5-pro": "gemini",
  "gemini-2.0-flash": "gemini",
  "gemini-pro": "gemini",

  // MiniMax family
  "minimax-m2.7": "minimax",
  "minimax-m1.5": "minimax",

  // Qwen family
  "qwen3.5-plus": "qwen",
  "qwen3.5": "qwen",
  "qwen-max": "qwen",

  // GLM family
  "glm-5.1": "glm",
  "glm-5": "glm",
  "glm-4": "glm",

  // Kimi family
  "kimi-k2.6": "kimi",
  "kimi-k2.5": "kimi",
  "k2p5": "kimi",

  // Grok family
  "grok-code-fast-1": "grok",
  "grok-3": "grok",
}

const FALLBACK_CHAINS: Record<string, FallbackEntry[]> = {
  nexus: [
    { model: "anthropic/claude-opus-4-7", provider: "anthropic", variant: "max" },
    { model: "opencode-go/kimi-k2.6", provider: "opencode-go" },
    { model: "kimi-for-coding/k2p5", provider: "kimi-for-coding" },
    { model: "opencode-go/glm-5.1", provider: "opencode-go" },
    { model: "openai/gpt-5.5", provider: "openai", variant: "medium" },
  ],

  quasar: [
    { model: "openai/gpt-5.5", provider: "openai", variant: "high" },
    { model: "anthropic/claude-sonnet-4-6", provider: "anthropic" },
    { model: "opencode-go/glm-5.1", provider: "opencode-go" },
    { model: "google/gemini-3.1-pro", provider: "google", variant: "high" },
  ],

  pulsar: [
    { model: "openai/gpt-5.4-mini", provider: "openai" },
    { model: "opencode-go/qwen3.5-plus", provider: "opencode-go" },
    { model: "github-copilot/grok-code-fast-1", provider: "github-copilot" },
    { model: "opencode-go/minimax-m2.7", provider: "opencode-go" },
  ],

  nova: [
    { model: "openai/gpt-5.4-mini", provider: "openai" },
    { model: "opencode-go/qwen3.5-plus", provider: "opencode-go" },
    { model: "opencode-go/minimax-m2.7", provider: "opencode-go" },
  ],

  nebula: [
    { model: "google/gemini-3.1-pro", provider: "google", variant: "high" },
    { model: "anthropic/claude-sonnet-4-6", provider: "anthropic" },
    { model: "opencode-go/kimi-k2.6", provider: "opencode-go" },
  ],

  orbit: [
    { model: "opencode-go/minimax-m2.7", provider: "opencode-go" },
    { model: "openai/gpt-5.4-mini", provider: "openai" },
    { model: "github-copilot/grok-code-fast-1", provider: "github-copilot" },
  ],
}

function buildModelFallback(agent: string, chain: FallbackEntry[]): ModelFallback {
  return {
    agent,
    chain,
    getBest(availableProviders: string[]): string {
      for (const entry of chain) {
        if (availableProviders.includes(entry.provider)) {
          return entry.model
        }
      }
      // Fallback to first entry if no providers match
      return chain[0]?.model ?? ""
    },
  }
}

export const AGENT_FALLBACKS: Record<string, ModelFallback> = Object.fromEntries(
  Object.entries(FALLBACK_CHAINS).map(([agent, chain]) => [agent, buildModelFallback(agent, chain)]),
)

export function resolveModel(agentName: string, availableProviders: string[]): string {
  const fallback = AGENT_FALLBACKS[agentName]
  if (!fallback) {
    throw new Error(`Unknown agent: ${agentName}`)
  }
  return fallback.getBest(availableProviders)
}

export function getFallbackChain(agentName: string): FallbackEntry[] {
  const chain = FALLBACK_CHAINS[agentName]
  if (!chain) {
    throw new Error(`Unknown agent: ${agentName}`)
  }
  return chain
}

export function getAgentDefaultModel(agentName: string): string {
  const chain = FALLBACK_CHAINS[agentName]
  if (!chain || chain.length === 0) {
    throw new Error(`Unknown agent: ${agentName}`)
  }
  return chain[0].model
}

export function isGptModel(model: string): boolean {
  // Strip provider prefix if present
  const modelName = model.includes("/") ? model.split("/")[1] : model
  return MODEL_FAMILIES[modelName] === "gpt"
}

export function getModelVariant(model: string): string | undefined {
  // Check if model string includes variant suffix (e.g., "openai/gpt-5.5:high")
  if (model.includes(":")) {
    return model.split(":")[1]
  }

  // Look up in fallback chains for explicit variant
  const modelName = model.includes("/") ? model.split("/")[1] : model
  for (const chain of Object.values(FALLBACK_CHAINS)) {
    for (const entry of chain) {
      if (entry.model === model || entry.model.endsWith(`/${modelName}`)) {
        return entry.variant
      }
    }
  }

  return undefined
}

export function getModelFamily(model: string): ModelFamily {
  const modelName = model.includes("/") ? model.split("/")[1] : model
  return MODEL_FAMILIES[modelName] ?? "unknown"
}

export function getAllAgentNames(): string[] {
  return Object.keys(FALLBACK_CHAINS)
}
