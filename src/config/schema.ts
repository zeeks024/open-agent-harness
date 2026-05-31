/**
 * Zod v4 schemas for open-agent-harness configuration pipeline.
 *
 * Mirrors the 6-phase config resolution from oh-my-openagent:
 *   1. Agent overrides (model, prompt, temperature, fallbacks)
 *   2. Category overrides (model, variant, temperature)
 *   3. Hook toggles (enable/disable individual hooks)
 *   4. MCP configuration (enable/disable + per-MCP config)
 *   5. Fallback model chains
 *   6. Top-level harness config (ultrawork, ralph, tmux, background)
 */

import { z } from "zod"

// ---------------------------------------------------------------------------
// Phase 1: Agent-level overrides
// ---------------------------------------------------------------------------

/** Per-agent variant preference for model routing. */
export const VariantSchema = z.enum(["max", "high", "balanced", "low"])

export type Variant = z.infer<typeof VariantSchema>

/** Override settings applied to a single agent. */
export const AgentOverrideSchema = z.object({
  /** Primary model identifier (e.g. "anthropic/claude-opus-4-7"). */
  model: z.string(),
  /** Optional prompt file path (e.g. ".opencode/skills/nexus/SKILL.md"). */
  prompt: z.string().optional(),
  /** Sampling temperature (0.0–2.0). */
  temperature: z.number().optional(),
  /** Top-p nucleus sampling (0.0–1.0). */
  topP: z.number().optional(),
  /** Top-k sampling. */
  topK: z.number().optional(),
  /** Maximum output tokens. */
  maxOutputTokens: z.number().optional(),
  /** Fallback model chain for this agent. */
  fallback_models: z.array(z.string()).optional(),
  /** Variant preference for model routing. */
  variant: VariantSchema.optional(),
})

export type AgentOverride = z.infer<typeof AgentOverrideSchema>

// ---------------------------------------------------------------------------
// Phase 2: Category-level overrides
// ---------------------------------------------------------------------------

/** Override settings applied to a task category. */
export const CategoryOverrideSchema = z.object({
  /** Primary model identifier for this category. */
  model: z.string(),
  /** Variant preference for model routing. */
  variant: VariantSchema.optional(),
  /** Sampling temperature override. */
  temperature: z.number().optional(),
})

export type CategoryOverride = z.infer<typeof CategoryOverrideSchema>

// ---------------------------------------------------------------------------
// Phase 3: Hook toggles
// ---------------------------------------------------------------------------

/**
 * Record mapping hook names to enabled/disabled state.
 *
 * Known hooks: session.idle, session.updated, chat.params, chat.message,
 * tool.execute.before, tool.execute.after, file.edited, message.updated,
 * todo.updated, event
 */
export const HookToggleSchema = z.record(z.string(), z.boolean())

export type HookToggle = z.infer<typeof HookToggleSchema>

// ---------------------------------------------------------------------------
// Phase 4: MCP configuration
// ---------------------------------------------------------------------------

/** Per-MCP configuration with enable flag and optional settings. */
export const McpEntrySchema = z.object({
  /** Whether this MCP server is enabled. */
  enabled: z.boolean(),
  /** Optional MCP-specific configuration key-value pairs. */
  config: z.record(z.string(), z.unknown()).optional(),
})

export type McpEntry = z.infer<typeof McpEntrySchema>

/** Record mapping MCP names to their configuration. */
export const McpConfigSchema = z.record(z.string(), McpEntrySchema)

export type McpConfig = z.infer<typeof McpConfigSchema>

// ---------------------------------------------------------------------------
// Phase 5: Fallback model chains
// ---------------------------------------------------------------------------

/** Extended fallback entry with optional variant. */
export const FallbackModelEntrySchema = z.object({
  /** Model identifier (e.g. "openai/gpt-5.5"). */
  model: z.string(),
  /** Optional variant preference. */
  variant: z.string().optional(),
})

export type FallbackModelEntry = z.infer<typeof FallbackModelEntrySchema>

/**
 * Fallback model chain: either a simple array of model strings,
 * or an array of objects with model + optional variant.
 */
export const FallbackModelSchema = z.union([
  z.array(z.string()),
  z.array(FallbackModelEntrySchema),
])

export type FallbackModel = z.infer<typeof FallbackModelSchema>

// ---------------------------------------------------------------------------
// Phase 6: Top-level harness configuration
// ---------------------------------------------------------------------------

/** Ultrawork mode configuration. */
export const UltraworkConfigSchema = z.object({
  /** Override model for ultrawork sessions. */
  model: z.string().optional(),
  /** Variant preference for ultrawork. */
  variant: z.string().optional(),
  /** Maximum iterations before forced termination. */
  maxIterations: z.number().optional(),
})

export type UltraworkConfig = z.infer<typeof UltraworkConfigSchema>

/** Ralph Loop configuration. */
export const RalphConfigSchema = z.object({
  /** Override model for ralph loop sessions. */
  model: z.string().optional(),
  /** Variant preference for ralph loop. */
  variant: z.string().optional(),
  /** Maximum correction attempts before abort. */
  maxCorrections: z.number().optional(),
})

export type RalphConfig = z.infer<typeof RalphConfigSchema>

/** Tmux session manager configuration. */
export const TmuxConfigSchema = z.object({
  /** Whether tmux integration is enabled. */
  enabled: z.boolean().optional(),
  /** Automatically clean up stale tmux sessions. */
  autoCleanup: z.boolean().optional(),
})

export type TmuxConfig = z.infer<typeof TmuxConfigSchema>

/** Background task manager configuration. */
export const BackgroundConfigSchema = z.object({
  /** Default concurrency limit for background tasks. */
  defaultConcurrency: z.number().optional(),
  /** Per-provider concurrency overrides. */
  providerLimits: z.record(z.string(), z.number()).optional(),
})

export type BackgroundConfig = z.infer<typeof BackgroundConfigSchema>

/**
 * Top-level open-agent-harness configuration combining all phases.
 *
 * This is the root schema validated against `.opencode/open-agent-harness.jsonc`.
 */
export const OpenAgentHarnessConfigSchema = z.object({
  /** Per-agent overrides keyed by agent name. */
  agents: z.record(z.string(), AgentOverrideSchema).optional(),
  /** Per-category overrides keyed by category name. */
  categories: z.record(z.string(), CategoryOverrideSchema).optional(),
  /** Hook enable/disable toggles. */
  hooks: HookToggleSchema.optional(),
  /** MCP server configurations. */
  mcp: McpConfigSchema.optional(),
  /** Global fallback model chains. */
  fallback_models: FallbackModelSchema.optional(),
  /** Ultrawork mode settings. */
  ultrawork: UltraworkConfigSchema.optional(),
  /** Ralph Loop settings. */
  ralph: RalphConfigSchema.optional(),
  /** Tmux session manager settings. */
  tmux: TmuxConfigSchema.optional(),
  /** Background task manager settings. */
  background: BackgroundConfigSchema.optional(),
})

export type OpenAgentHarnessConfig = z.infer<typeof OpenAgentHarnessConfigSchema>
