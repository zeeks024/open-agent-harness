import { parse } from "jsonc-parser"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import {
  type OpenAgentHarnessConfig,
  OpenAgentHarnessConfigSchema,
  type AgentOverride,
  type FallbackModelEntry,
} from "./schema"

const CONFIG_FILENAME = "open-agent-harness.jsonc"
const CONFIG_DIR = ".opencode"

/**
 * Read and parse the JSONC config file from a project directory.
 * Returns an empty config object if the file does not exist.
 */
export async function loadPluginConfig(
  directory: string,
): Promise<Partial<OpenAgentHarnessConfig>> {
  const configPath = join(directory, CONFIG_DIR, CONFIG_FILENAME)

  if (!existsSync(configPath)) {
    return {}
  }

  const raw = readFileSync(configPath, "utf-8")
  const parsed = parse(raw) as unknown

  const result = OpenAgentHarnessConfigSchema.safeParse(parsed)
  if (!result.success) {
    return {}
  }

  return result.data
}

/**
 * Deep merge two config objects with override priority.
 * Arrays are replaced (not concatenated).
 * Nested objects are merged recursively.
 */
export function mergeConfigs(
  base: Partial<OpenAgentHarnessConfig>,
  override: Partial<OpenAgentHarnessConfig>,
): Partial<OpenAgentHarnessConfig> {
  const merged: Record<string, unknown> = { ...base }

  for (const key of Object.keys(override)) {
    const overrideValue = (override as Record<string, unknown>)[key]
    const baseValue = merged[key]

    if (overrideValue === undefined) continue

    if (
      typeof overrideValue === "object" &&
      !Array.isArray(overrideValue) &&
      overrideValue !== null &&
      typeof baseValue === "object" &&
      !Array.isArray(baseValue) &&
      baseValue !== null
    ) {
      merged[key] = { ...baseValue, ...overrideValue }
    } else {
      merged[key] = overrideValue
    }
  }

  return merged as Partial<OpenAgentHarnessConfig>
}

/**
 * Resolve the effective configuration for a specific agent.
 * Combines the agent's default settings with any user-defined overrides.
 */
export function resolveAgentConfig(
  agentName: string,
  config: Partial<OpenAgentHarnessConfig>,
): { model: string; fallback_models: string[]; temperature?: number } {
  const agentOverride = config.agents?.[agentName] as AgentOverride | undefined

  const model = agentOverride?.model ?? ""
  const temperature = agentOverride?.temperature

  const fallbackModels = resolveFallbackModels(agentOverride)

  return { model, fallback_models: fallbackModels, temperature }
}

/**
 * Extract fallback model strings from an agent override.
 * Handles both string arrays and object arrays with model/variant.
 */
function resolveFallbackModels(
  agentOverride: AgentOverride | undefined,
): string[] {
  if (!agentOverride?.fallback_models) return []

  return agentOverride.fallback_models.map((entry) => {
    if (typeof entry === "string") return entry
    const typed = entry as FallbackModelEntry
    return typed.model
  })
}

/**
 * Check whether a specific hook is enabled.
 * Defaults to enabled when no toggle is configured.
 */
export function isHookEnabled(
  hookName: string,
  config: Partial<OpenAgentHarnessConfig>,
): boolean {
  if (!config.hooks) return true
  const value = config.hooks[hookName]
  return value !== false
}

/**
 * Get the concurrency limit for a specific provider.
 * Falls back to defaultConcurrency, then to 4.
 */
export function getConcurrencyLimit(
  provider: string,
  config: Partial<OpenAgentHarnessConfig>,
): number {
  const bg = config.background
  if (!bg) return 4

  if (bg.providerLimits?.[provider] !== undefined) {
    return bg.providerLimits[provider]
  }

  return bg.defaultConcurrency ?? 4
}
