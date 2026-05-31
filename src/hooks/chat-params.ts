import type { Hooks, ProviderContext } from "@opencode-ai/plugin"
import type { Model } from "@opencode-ai/sdk"
import { getModelCapability } from "../shared/model-capabilities"
import { getSessionState } from "../shared/state"
import { getNextModel, resetFailures, getFailedModels } from "../shared/fallback-runtime"

interface ParamProfile {
  temperature: number
  topP: number
  topK?: number
  maxOutputTokens: number | undefined
  options?: Record<string, any>
}

const PROFILES: Record<string, ParamProfile> = {
  "claude-like": {
    temperature: 1.0,
    topP: 0.9,
    topK: 40,
    maxOutputTokens: 8192,
  },
  "gpt-native": {
    temperature: 0.7,
    topP: 0.9,
    maxOutputTokens: 8192,
  },
  "fast-model": {
    temperature: 0.8,
    topP: 0.9,
    topK: 40,
    maxOutputTokens: 4096,
  },
}

const AGENT_OVERRIDES: Record<string, Partial<ParamProfile>> = {
  quasar: { temperature: 0.5, topP: 0.95 },
  pulsar: { temperature: 1.1, topP: 0.95 },
  nova: { temperature: 1.0, topP: 0.95 },
  nebula: { temperature: 1.1, topP: 0.9 },
  orbit: { temperature: 0.6, topP: 0.9 },
}

const MODE_OVERRIDES: Record<string, Partial<ParamProfile>> = {
  ultrawork: { maxOutputTokens: 16384 },
  ralph: { maxOutputTokens: 16384 },
}

function buildParams(
  modelKey: string,
  agent: string,
  mode: string,
): Partial<ParamProfile> {
  const capability = getModelCapability(modelKey)
  let profile: ParamProfile

  if (capability.isGptNative) {
    profile = { ...PROFILES["gpt-native"] }
  } else if (capability.isFastModel) {
    profile = { ...PROFILES["fast-model"] }
  } else {
    profile = { ...PROFILES["claude-like"] }
  }

  const agentOverride = AGENT_OVERRIDES[agent.toLowerCase()]
  if (agentOverride) {
    if (agentOverride.temperature !== undefined) profile.temperature = agentOverride.temperature
    if (agentOverride.topP !== undefined) profile.topP = agentOverride.topP
    if (agentOverride.topK !== undefined) profile.topK = agentOverride.topK
    if (agentOverride.maxOutputTokens !== undefined) profile.maxOutputTokens = agentOverride.maxOutputTokens
  }

  const modeOverride = MODE_OVERRIDES[mode]
  if (modeOverride) {
    if (modeOverride.maxOutputTokens !== undefined) profile.maxOutputTokens = modeOverride.maxOutputTokens
  }

  return profile
}

export function createChatParamsHook(): NonNullable<Hooks["chat.params"]> {
  return async (
    input: {
      sessionID: string
      agent: string
      model: Model
      provider: ProviderContext
      message: any
    },
    output: {
      temperature: number
      topP: number
      topK: number
      maxOutputTokens: number | undefined
      options: Record<string, any>
    },
  ) => {
    const state = getSessionState(input.sessionID)
    const mode = state.mode

    const currentModelKey = `${input.model.providerID}/${input.model.name}`
    const failedModels = getFailedModels(input.sessionID, input.agent)
    const modelKey = failedModels.length > 0 && failedModels.includes(currentModelKey)
      ? (getNextModel(input.sessionID, input.agent) ?? currentModelKey)
      : currentModelKey

    if (failedModels.length > 0 && failedModels.includes(currentModelKey) && getNextModel(input.sessionID, input.agent)) {
      resetFailures(input.sessionID, input.agent)
    }

    const params = buildParams(modelKey, input.agent, mode)

    if (params.temperature !== undefined) output.temperature = params.temperature
    if (params.topP !== undefined) output.topP = params.topP
    if (params.topK !== undefined) output.topK = params.topK
    if (params.maxOutputTokens !== undefined) output.maxOutputTokens = params.maxOutputTokens
    if (params.options) Object.assign(output.options, params.options)
  }
}
