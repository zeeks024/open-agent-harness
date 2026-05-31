export interface ModelCapability {
  provider: string
  modelId: string
  isClaudeLike: boolean
  isGptNative: boolean
  isFastModel: boolean
  contextWindow: number
}

const MODEL_CAPABILITIES: Record<string, ModelCapability> = {
  "opencode-go/kimi-k2.6": {
    provider: "opencode-go",
    modelId: "kimi-k2.6",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: false,
    contextWindow: 131072,
  },
  "opencode-go/kimi-k2.5": {
    provider: "opencode-go",
    modelId: "kimi-k2.5",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: false,
    contextWindow: 131072,
  },
  "opencode-go/glm-5.1": {
    provider: "opencode-go",
    modelId: "glm-5.1",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: false,
    contextWindow: 131072,
  },
  "opencode-go/glm-5": {
    provider: "opencode-go",
    modelId: "glm-5",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: false,
    contextWindow: 131072,
  },
  "opencode-go/minimax-m2.7": {
    provider: "opencode-go",
    modelId: "minimax-m2.7",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: true,
    contextWindow: 131072,
  },
  "opencode-go/qwen3.5-plus": {
    provider: "opencode-go",
    modelId: "qwen3.5-plus",
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: true,
    contextWindow: 1000000,
  },
}

export function getModelCapability(model: string): ModelCapability {
  return MODEL_CAPABILITIES[model] ?? {
    provider: "unknown",
    modelId: model,
    isClaudeLike: true,
    isGptNative: false,
    isFastModel: false,
    contextWindow: 131072,
  }
}

export function isClaudeLike(model: string): boolean {
  return getModelCapability(model).isClaudeLike
}

export function isGptNative(model: string): boolean {
  return getModelCapability(model).isGptNative
}

export function isFastModel(model: string): boolean {
  return getModelCapability(model).isFastModel
}
