export { SUBAGENTS, getSubagent, getAllSubagents, getSubagentsByRole, getSubagentsByCategory, canDelegate, getDelegationChain } from "./definitions"
export type { SubagentDefinition, AgentRole, AgentCategory } from "./definitions"
export { spawnSubagent, startSubagent, completeSubagent, failSubagent, cancelSubagent, incrementSubagentIteration, getSubagentInstance, getActiveSubagents, getCompletedSubagents, getFailedSubagents, getSessionSubagentSummary } from "./lifecycle"
export type { SubagentInstance, SubagentStatus } from "./lifecycle"
