export interface MCPConfig {
  name: string
  transport: string
  baseUrl: string
}

const BUILTIN_MCS: Record<string, MCPConfig> = {
  context7: {
    name: "context7",
    transport: "http",
    baseUrl: "https://context7.com",
  },
  websearch: {
    name: "websearch",
    transport: "http",
    baseUrl: "https://api.exa.ai",
  },
  grep_app: {
    name: "grep_app",
    transport: "http",
    baseUrl: "https://grep.app",
  },
}

export function getBuiltinMCPs(): MCPConfig[] {
  return Object.values(BUILTIN_MCS)
}

export function getMCPConfig(name: string): MCPConfig | undefined {
  return BUILTIN_MCS[name]
}

export default BUILTIN_MCS
