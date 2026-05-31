import type { Hooks, PluginInput } from "@opencode-ai/plugin"

interface ContextInjectorState {
  injected: boolean
}

const sessionState: Map<string, ContextInjectorState> = new Map()

function getOrCreateState(sessionId: string): ContextInjectorState {
  if (!sessionState.has(sessionId)) {
    sessionState.set(sessionId, { injected: false })
  }
  return sessionState.get(sessionId)!
}

export function createContextInjectorHook(
  ctx: PluginInput,
): NonNullable<Hooks["chat.message"]> {
  return async (
    input: {
      sessionID: string
      agent?: string
      model?: { providerID: string; modelID: string }
      messageID?: string
      variant?: string
    },
    output: { message: unknown; parts: unknown[] },
  ) => {
    const state = getOrCreateState(input.sessionID)

    if (state.injected) {
      return
    }

    const contextParts: string[] = []
    const { client, directory } = ctx

    try {
      const fs = await import("fs")
      const path = await import("path")

      const readmePath = path.join(directory, "README.md")
      if (fs.existsSync(readmePath)) {
        const readmeContent = fs.readFileSync(readmePath, "utf-8")
        contextParts.push(
          `## Project README\n\n\`\`\`\n${readmeContent.slice(0, 3000)}\n\`\`\``,
        )
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Context injector: README.md injected",
            extra: { sessionId: input.sessionID, path: readmePath },
          },
        })
      }

      const agentsRoot = path.join(directory, "AGENTS.md")
      const agentsOpencode = path.join(directory, ".opencode", "AGENTS.md")

      if (fs.existsSync(agentsOpencode)) {
        const agentsContent = fs.readFileSync(agentsOpencode, "utf-8")
        contextParts.push(
          `## Agent Instructions (.opencode/AGENTS.md)\n\n\`\`\`\n${agentsContent.slice(0, 5000)}\n\`\`\``,
        )
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Context injector: .opencode/AGENTS.md injected",
            extra: { sessionId: input.sessionID, path: agentsOpencode },
          },
        })
      } else if (fs.existsSync(agentsRoot)) {
        const agentsContent = fs.readFileSync(agentsRoot, "utf-8")
        contextParts.push(
          `## Agent Instructions (AGENTS.md)\n\n\`\`\`\n${agentsContent.slice(0, 5000)}\n\`\`\``,
        )
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Context injector: AGENTS.md injected",
            extra: { sessionId: input.sessionID, path: agentsRoot },
          },
        })
      }

      const rulesPath = path.join(directory, ".omo", "rules", "core.md")
      if (fs.existsSync(rulesPath)) {
        const rulesContent = fs.readFileSync(rulesPath, "utf-8")
        contextParts.push(
          `## Core Rules (.omo/rules/core.md)\n\n\`\`\`\n${rulesContent.slice(0, 3000)}\n\`\`\``,
        )
        await client.app.log({
          body: {
            service: "open-agent-harness",
            level: "info",
            message: "Context injector: core rules injected",
            extra: { sessionId: input.sessionID, path: rulesPath },
          },
        })
      }
    } catch (err) {
      await client.app.log({
        body: {
          service: "open-agent-harness",
          level: "error",
          message: "Context injector: failed to read context files",
          extra: { sessionId: input.sessionID, error: String(err) },
        },
      })
    }

    if (contextParts.length > 0) {
      const contextBlock = `# Project Context\n\nThe following context has been automatically injected from your project files:\n\n${contextParts.join("\n\n---\n\n")}\n\nUse this context to inform your responses.`

      const contextPart = {
        type: "text" as const,
        content: contextBlock,
      }

      if (Array.isArray(output.parts)) {
        output.parts.unshift(contextPart)
      }

      await client.app.log({
        body: {
          service: "open-agent-harness",
          level: "info",
          message: `Context injector: injected ${contextParts.length} context blocks`,
          extra: { sessionId: input.sessionID, blockCount: contextParts.length },
        },
      })
    }

    state.injected = true
  }
}

export function resetContextInjector(sessionId: string): void {
  sessionState.delete(sessionId)
}
