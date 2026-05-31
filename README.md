# Open Agent Harness

Multi-agent orchestration harness for OpenCode. Subscription-aware model routing, specialized agents, ultrawork mode, and persistent execution loops.

> Don't learn OpenCode. Just use OAH.

## Quick Start

### Install

```bash
# Via bunx (recommended)
bunx open-agent-harness setup

# Or from your project directory
oah setup
```

### Setup

The interactive installer asks about your AI provider subscriptions and auto-configures optimal models:

```bash
oah setup
```

It detects: Claude Pro/Max, OpenAI/ChatGPT Plus, Gemini, GitHub Copilot, OpenCode Go, Kimi for Coding, Z.ai, OpenCode Zen.

### Build Something

```
# Inside OpenCode session
/ultrawork "build a REST API for managing tasks"
```

That's it. Everything else is automatic.

## Features

### Subscription-Aware Model Routing

The installer detects which providers you have and assigns optimal models per agent:

| Subscription | Gets |
|-------------|------|
| **Claude Pro/Max** | Nexus → claude-opus-4-7, Quasar → claude-sonnet-4-6 |
| **OpenAI/ChatGPT Plus** | Quasar → gpt-5.5, Pulsar → gpt-5.4-mini |
| **Gemini** | Nebula → gemini-3.1-pro |
| **OpenCode Go** | nexus: kimi-k2.6, quasar: glm-5.1, pulsar: minimax-m2.7, nova: qwen3.5-plus |
| **Kimi for Coding** | Nexus → k2p5 |
| **GitHub Copilot** | Fallback models for all agents |
| **None** | OpenCode Go defaults |

Each agent has a **fallback chain** - if the primary model fails, it automatically tries the next provider.

### Orchestration Modes

| Mode | What it is | Use For |
|------|-----------|---------|
| **Ultrawork** | Persistent execution until 100% complete | End-to-end feature work |
| **Ralph Loop** | Self-referential adaptive loop with verification | Complex tasks with unclear scope |
| **Team** | Parallel multi-agent orchestration | Coordinated work on shared tasks |

### Specialized Agents

| Agent | Default Model | Role |
|-------|--------------|------|
| **Nexus** | opencode-go/kimi-k2.6 | Main orchestrator - plans, delegates, drives completion |
| **Quasar** | opencode-go/glm-5.1 | Architecture & debugging - high-IQ reasoning |
| **Pulsar** | opencode-go/minimax-m2.7 | Fast codebase grep - finds patterns and structure |
| **Nova** | opencode-go/qwen3.5-plus | External docs lookup - searches docs and OSS |
| **Nebula** | opencode-go/kimi-k2.6 | Frontend/UI specialist - design, CSS, components |
| **Orbit** | opencode-go/minimax-m2.7 | Git operations - commits, rebase, history |

### Built-in MCPs

| MCP | Purpose |
|-----|---------|
| **context7** | Official documentation lookup |
| **websearch** | Real-time web search via Exa AI |
| **grep_app** | GitHub code search |

### Context Injection

Automatically injects project context on first message:
- `README.md` - project overview
- `AGENTS.md` or `.opencode/AGENTS.md` - agent instructions
- `.omo/rules/core.md` - behavioral rules

### Session Recovery

- Tracks session errors with configurable thresholds
- Detects rate limit errors → suggests retry with backoff
- Detects context window exceeded → suggests compaction
- Preserves goal state across context compaction

### IntentGate

Protects against:
- Destructive commands (`rm -rf /`, `dd`, `mkfs`, etc.)
- Protected files (`.env`, `.ssh`, `.aws`, secrets)
- Git operations in persistent mode
- Unauthorized subagent delegation

### In-Session Commands

| Command | Effect |
|---------|--------|
| `/ultrawork <goal>` | Persistent execution until complete |
| `/ulw-loop` | Self-referential adaptive loop |
| `/init-deep` | Generate hierarchical AGENTS.md files across project |
| `/refactor` | Intelligent refactoring with LSP + AST-grep analysis |
| `/start-work` | Prometheus-style interview planning before implementation |
| `/status` | Show orchestration status |

## Architecture

```
open-agent-harness/
├── src/
│   ├── index.ts                    # Plugin entry point (10 hooks)
│   ├── hooks/
│   │   ├── tools.ts                # Custom tools (ultrawork, ralph, hashline_edit, etc.)
│   │   ├── chat-params.ts          # Model-specific parameter tuning
│   │   ├── context-injector.ts     # Auto-inject README, AGENTS.md, rules
│   │   └── session-recovery.ts     # Error recovery, rate limit detection
│   ├── shared/
│   │   ├── state.ts                # Orchestration state manager
│   │   ├── loop.ts                 # Ultrawork/ralph loop controller
│   │   ├── fallbacks.ts            # Per-agent model fallback chains
│   │   └── subagents/              # Subagent definitions and lifecycle
│   └── mcp/
│       └── index.ts                # Built-in MCP configurations
├── .opencode/
│   ├── command/                    # Slash commands (ultrawork, ulw-loop, init-deep, refactor, start-work)
│   ├── skills/                     # Agent skills (nexus, quasar, pulsar, nova, nebula, orbit, playwright, review-work)
│   └── open-agent-harness.jsonc    # Plugin configuration with fallback chains
├── .omo/
│   └── rules/                      # Agent behavior rules
└── bin/
    └── oah.js                      # CLI (setup, doctor, version)
```

## Configuration

After running `oah setup`, your `.opencode/open-agent-harness.jsonc` includes all 6 agents with fallback chains:

```jsonc
{
  "plugin": ["open-agent-harness"],
  "agents": {
    "nexus": {
      "model": "anthropic/claude-opus-4-7",
      "fallback_models": ["opencode-go/kimi-k2.6", "kimi-for-coding/k2p5"]
    },
    "quasar": {
      "model": "openai/gpt-5.5",
      "fallback_models": ["anthropic/claude-sonnet-4-6", "opencode-go/glm-5.1"]
    }
    // ... pulsar, nova, nebula, orbit
  }
}
```

## Doctor

Verify your installation:

```bash
oah doctor
```

Checks: OpenCode installed, plugin registered, config valid, skills installed, rules installed, models configured.

## Requirements

- OpenCode 1.0.150 or higher
- Node.js 18+ or Bun
- At least one AI provider subscription (OpenCode Go recommended)

## Tests

```bash
npx vitest run
# 124 tests across: state manager (11), loop controller (10), subagent definitions (13), chat.params hook (6), hashline core (53), fallback runtime (31)
```

## License

MIT
