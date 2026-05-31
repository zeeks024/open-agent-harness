# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-05-31

### Added

- **Subscription-Aware Model Routing** - Auto-detects AI provider subscriptions (Claude Pro/Max, OpenAI Plus, Gemini, OpenCode Go, Kimi, Copilot) and assigns optimal models per agent
- **Per-Agent Fallback Chains** - Automatic model failover when primary model fails, with error classification (rate_limit, context_exceeded, model_error)
- **Exponential Backoff Retry** - Rate limit detection with `Retry-After` header parsing and exponential backoff (1s-30s)
- **Context Window Recovery** - Context exceeded detection with compaction trigger
- **6 Specialized Agents** - Nexus (orchestrator), Quasar (architecture/debugging), Pulsar (codebase grep), Nova (docs lookup), Nebula (frontend/UI), Orbit (git operations)
- **3 Orchestration Modes** - Ultrawork (persistent execution), Ralph Loop (self-referential adaptive loop), Team Mode (parallel multi-agent)
- **Built-in MCPs** - context7 (documentation), websearch (Exa AI), grep_app (GitHub code search)
- **Context Injection** - Auto-injects README.md, AGENTS.md, and rules on first message
- **Session Recovery** - Error tracking, rate limit detection, context compaction, goal state preservation
- **IntentGate** - Protection against destructive commands, protected files, unauthorized operations
- **Hashline Edits** - Content-addressable line references for precise code editing with deduplication and sorting
- **In-Session Commands** - `/ultrawork`, `/ulw-loop`, `/init-deep`, `/refactor`, `/start-work`, `/status`
- **Interactive CLI** - `oah setup` wizard and `oah doctor` verification
- **Metis + Momus Agents** - Pre-planning consultant and plan critic for rigorous planning workflows
- **Compaction Hooks** - Goal state preservation across context compaction
- **Chat Params Hook** - Model-specific parameter tuning
- **124 Tests** - State manager, loop controller, subagent definitions, chat params, hashline core, fallback runtime
