# Contributing to Open Agent Harness

Thank you for your interest in contributing! This project is a multi-agent orchestration harness for OpenCode.

## Development Setup

### Prerequisites

- [Bun](https://bun.sh/) 1.0+ (or Node.js 18+ with npm)
- [OpenCode](https://opencode.ai/) 1.0.150+ (for integration testing)

### Getting Started

```bash
# Clone the repository
git clone https://github.com/zeeks024/open-agent-harness.git
cd open-agent-harness

# Install dependencies
bun install

# Build the project
bun run build

# Run tests
bun run test

# Type check
bun run typecheck
```

## Project Structure

```
open-agent-harness/
├── src/
│   ├── index.ts              # Plugin entry point (registers all hooks)
│   ├── agents/               # Agent definitions and configurations
│   ├── commands/             # Slash command implementations
│   ├── config/               # Configuration pipeline and schema
│   ├── features/             # Feature implementations (ultrawork, team mode, etc.)
│   ├── hashline/             # Content-addressable edit system
│   ├── hooks/                # OpenCode plugin hooks
│   ├── mcp/                  # Built-in MCP configurations
│   ├── prompts/              # Agent prompt templates
│   ├── shared/               # Shared utilities (state, loop, fallbacks)
│   ├── skills/               # Agent skill definitions
│   └── tools/                # Custom tool implementations
├── .opencode/                # OpenCode plugin configuration
│   ├── command/              # Slash command definitions
│   └── skills/               # Skill markdown files
├── .omo/                     # OMO rules
├── bin/                      # CLI entry point
└── tests/                    # Test files
```

## Coding Standards

### TypeScript

- Strict mode enabled - no `any`, no `@ts-ignore`, no `@ts-expect-error`
- Use explicit return types for exported functions
- Prefer `const` over `let`, avoid `var`
- Use ES modules (`import`/`export`), not CommonJS

### Testing

- Tests live alongside source in `tests/` directory
- Use [Vitest](https://vitest.dev/) for testing
- Run `bun run test` before submitting PRs
- Add tests for new features and bug fixes
- All 124 tests must pass

### Commits

- Use conventional commit format: `type(scope): description`
- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`
- Keep commits atomic - one logical change per commit

### Building

```bash
bun run build    # Build for production
bun run clean    # Remove dist/
bun run typecheck # Type check without emitting
```

## Pull Requests

1. Create a feature branch from `main`
2. Make your changes
3. Ensure all tests pass: `bun run test`
4. Ensure build succeeds: `bun run build`
5. Ensure type check passes: `bun run typecheck`
6. Submit PR with clear description of changes

## Reporting Issues

- Include OpenCode version
- Include OAH version (`oah version`)
- Include error messages and stack traces
- Include steps to reproduce

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
