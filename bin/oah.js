#!/usr/bin/env node

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync, statSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import pc from "picocolors"

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const VERSION = "0.2.0"

const CONFIG_PATHS = {
  global: join(process.env.HOME || process.env.USERPROFILE || "", ".config", "opencode", "opencode.json"),
  project: join(process.cwd(), "opencode.json"),
}

const PLUGIN_CONFIG_PATH = join(process.cwd(), ".opencode", "open-agent-harness.jsonc")
const HARNESS_ROOT = join(__dirname, "..")

// ─── Default models (OpenCode Go fallback) ───────────────────────────────────

const DEFAULT_MODELS = {
  nexus: "opencode-go/kimi-k2.6",
  quasar: "opencode-go/glm-5.1",
  pulsar: "opencode-go/minimax-m2.7",
  nova: "opencode-go/qwen3.5-plus",
  nebula: "opencode-go/kimi-k2.6",
  orbit: "opencode-go/minimax-m2.7",
}

const AGENT_DESCRIPTIONS = {
  nexus: "Main orchestrator - plans, delegates, drives tasks to completion",
  quasar: "Architecture & debugging - high-IQ reasoning for hard problems",
  pulsar: "Codebase grep - finds patterns, structure, and existing code",
  nova: "Documentation lookup - searches external docs and OSS examples",
  nebula: "Frontend/UI specialist - design systems, CSS, component architecture",
  orbit: "Git operations - commits, branches, PRs, history analysis",
}

// ─── Model catalog ───────────────────────────────────────────────────────────

const MODEL_CATEGORIES = [
  {
    name: "OpenCode Go Models",
    models: [
      { id: "opencode-go/kimi-k2.6", tags: ["recommended", "nexus"] },
      { id: "opencode-go/glm-5.1", tags: ["recommended", "quasar"] },
      { id: "opencode-go/glm-5", tags: [] },
      { id: "opencode-go/minimax-m2.7", tags: ["recommended", "pulsar"] },
      { id: "opencode-go/qwen3.5-plus", tags: ["recommended", "nova"] },
      { id: "opencode-go/qwen3.6-plus", tags: [] },
    ],
  },
  {
    name: "Anthropic",
    models: [
      { id: "anthropic/claude-sonnet-4-6", tags: ["fast", "cost-effective"] },
      { id: "anthropic/claude-opus-4-7", tags: ["powerful", "expensive"] },
      { id: "anthropic/claude-3.5-sonnet", tags: [] },
    ],
  },
  {
    name: "OpenAI",
    models: [
      { id: "openai/gpt-5.5", tags: [] },
      { id: "openai/gpt-5.4-mini", tags: ["fast"] },
      { id: "openai/gpt-5.3-codex", tags: ["coding"] },
      { id: "openai/gpt-4.1", tags: [] },
    ],
  },
  {
    name: "Google",
    models: [
      { id: "google/gemini-3.1-pro", tags: [] },
      { id: "google/gemini-2.5-flash", tags: ["fast"] },
    ],
  },
  {
    name: "GitHub Copilot",
    models: [
      { id: "github-copilot/claude-opus-4-7", tags: ["fallback"] },
      { id: "github-copilot/gpt-5.5", tags: ["fallback"] },
      { id: "github-copilot/grok-code-fast-1", tags: ["fallback"] },
    ],
  },
  {
    name: "Specialized",
    models: [
      { id: "kimi-for-coding/k2p5", tags: ["coding", "kimi"] },
    ],
  },
]

// ─── Subscription → model mapping ────────────────────────────────────────────

const SUBSCRIPTION_MODEL_MAP = {
  claude: {
    nexus: "anthropic/claude-opus-4-7",
    quasar: "anthropic/claude-sonnet-4-6",
  },
  openai: {
    quasar: "openai/gpt-5.5",
    pulsar: "openai/gpt-5.4-mini",
  },
  gemini: {
    nebula: "google/gemini-3.1-pro",
  },
  opencode_go: {
    nexus: "opencode-go/kimi-k2.6",
    quasar: "opencode-go/glm-5.1",
    pulsar: "opencode-go/minimax-m2.7",
    nova: "opencode-go/qwen3.5-plus",
  },
  kimi_coding: {
    nexus: "kimi-for-coding/k2p5",
  },
  copilot: {
    // Copilot provides fallback models for any agent
    _fallback: [
      "github-copilot/claude-opus-4-7",
      "github-copilot/gpt-5.5",
      "github-copilot/grok-code-fast-1",
    ],
  },
}

const SUBSCRIPTION_LABELS = {
  claude: "Claude Pro/Max",
  openai: "OpenAI/ChatGPT Plus",
  gemini: "Gemini models",
  opencode_go: "OpenCode Go",
  kimi_coding: "Kimi for Coding",
  copilot: "GitHub Copilot",
  zai: "Z.ai Coding Plan",
  opencode_zen: "OpenCode Zen",
}

// ─── TUI helpers ─────────────────────────────────────────────────────────────

const SEPARATOR = pc.dim("─".repeat(50))
const CHECK = pc.green("✓")
const CROSS = pc.red("✗")
const ARROW = pc.cyan("▸")
const DOT = pc.dim("•")
const STAR = pc.yellow("★")

function header(title) {
  console.log(`\n${pc.bold(pc.cyan("┌" + "─".repeat(48) + "┐"))}`)
  console.log(`${pc.bold(pc.cyan("│"))}  ${pc.bold(pc.white(title))}${" ".repeat(Math.max(0, 46 - title.length))}${pc.bold(pc.cyan("│"))}`)
  console.log(`${pc.bold(pc.cyan("└" + "─".repeat(48) + "┘"))}\n`)
}

function section(title) {
  console.log(`\n${pc.bold(pc.yellow(SEPARATOR))}`)
  console.log(`${pc.bold(pc.yellow(title))}`)
  console.log(`${pc.bold(pc.yellow(SEPARATOR))}\n`)
}

function success(msg) {
  console.log(`  ${CHECK} ${pc.green(msg)}`)
}

function error(msg) {
  console.log(`  ${pc.red(CROSS)} ${pc.red(msg)}`)
}

function info(msg) {
  console.log(`  ${ARROW} ${pc.cyan(msg)}`)
}

function dim(msg) {
  console.log(`  ${DOT} ${pc.dim(msg)}`)
}

function highlight(msg) {
  console.log(`  ${STAR} ${pc.yellow(msg)}`)
}

async function prompt(question) {
  const readline = await import("node:readline")
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer) }))
}

// ─── Subscription detection ──────────────────────────────────────────────────

async function detectSubscriptions() {
  section("Provider Subscription Detection")
  info("Answer these questions to auto-configure optimal models.")
  dim("Your answers determine which providers are active and which models get assigned.")
  console.log("")

  const questions = [
    { key: "claude", text: "Do you have a Claude Pro/Max subscription?", hint: "(yes/no/max20)" },
    { key: "openai", text: "Do you have an OpenAI/ChatGPT Plus subscription?", hint: "(yes/no)" },
    { key: "gemini", text: "Will you integrate Gemini models?", hint: "(yes/no)" },
    { key: "copilot", text: "Do you have GitHub Copilot?", hint: "(yes/no)" },
    { key: "opencode_go", text: "Do you have OpenCode Go access?", hint: "($10/mo for GLM-5/5.1, Kimi K2.5/K2.6, MiniMax M2.7) (yes/no)" },
    { key: "kimi_coding", text: "Do you have Kimi for Coding subscription?", hint: "(yes/no)" },
    { key: "zai", text: "Do you have Z.ai Coding Plan?", hint: "(yes/no)" },
    { key: "opencode_zen", text: "Do you have OpenCode Zen access?", hint: "(yes/no)" },
  ]

  const subscriptions = {}
  for (const q of questions) {
    const answer = await prompt(pc.cyan(`  ${q.text} ${pc.dim(q.hint)} `))
    const trimmed = answer.trim().toLowerCase()
    if (q.key === "claude") {
      subscriptions[q.key] = trimmed === "yes" || trimmed === "y" || trimmed === "max20"
    } else {
      subscriptions[q.key] = trimmed === "yes" || trimmed === "y"
    }
  }

  const activeProviders = Object.entries(subscriptions)
    .filter(([, v]) => v)
    .map(([k]) => k)

  console.log("")
  if (activeProviders.length === 0) {
    dim("No subscriptions detected. Will use OpenCode Go default models.")
  } else {
    success(`Active providers: ${activeProviders.map((k) => pc.bold(SUBSCRIPTION_LABELS[k])).join(", ")}`)
  }

  return subscriptions
}

// ─── Auto-configure from subscriptions ───────────────────────────────────────

function autoConfigureModels(subscriptions) {
  const models = { ...DEFAULT_MODELS }
  const fallbackChains = {}
  const activeProviders = []

  // Apply subscription-specific model assignments
  for (const [key, mapping] of Object.entries(SUBSCRIPTION_MODEL_MAP)) {
    if (subscriptions[key]) {
      activeProviders.push(key)
      if (mapping._fallback) {
        // Copilot-style: add fallback chain for all agents
        for (const agent of Object.keys(DEFAULT_MODELS)) {
          if (!fallbackChains[agent]) fallbackChains[agent] = []
          fallbackChains[agent].push(...mapping._fallback)
        }
      } else {
        for (const [agent, model] of Object.entries(mapping)) {
          models[agent] = model
        }
      }
    }
  }

  // Build fallback chains: primary model → copilot fallbacks → default
  for (const agent of Object.keys(DEFAULT_MODELS)) {
    const chain = [models[agent]]
    if (fallbackChains[agent]) {
      chain.push(...fallbackChains[agent].filter((m) => m !== models[agent]))
    }
    // Add default as last resort if not already in chain
    if (!chain.includes(DEFAULT_MODELS[agent])) {
      chain.push(DEFAULT_MODELS[agent])
    }
    fallbackChains[agent] = chain
  }

  return { models, fallbackChains, activeProviders }
}

// ─── Model selection menu ────────────────────────────────────────────────────

function showModelMenu(agentName, defaultModel, autoModel) {
  console.log(`\n${pc.bold(pc.white(agentName))}`)
  console.log(`${pc.dim(AGENT_DESCRIPTIONS[agentName.toLowerCase()] || "")}\n`)

  // Quick setup option
  if (autoModel && autoModel !== defaultModel) {
    console.log(`  ${pc.bold(pc.green("  0. Auto-configured: " + autoModel))} ${pc.dim("(based on your subscriptions)")}`)
    console.log("")
  }

  let optionNum = autoModel ? 1 : 0
  const modelMap = {}

  for (const category of MODEL_CATEGORIES) {
    console.log(`  ${pc.bold(pc.magenta(category.name))}`)
    for (const model of category.models) {
      optionNum++
      const isDefault = model.id === defaultModel
      const isAuto = model.id === autoModel
      const tags = model.tags.map((t) => {
        if (t === "recommended") return pc.green("[rec]")
        if (t === "fast") return pc.blue("[fast]")
        if (t === "coding") return pc.yellow("[code]")
        if (t === "powerful") return pc.red("[power]")
        if (t === "expensive") return pc.red("[$$$]")
        if (t === "cost-effective") return pc.green("[$]")
        if (t === "fallback") return pc.dim("[fallback]")
        return `[${t}]`
      }).join(" ")

      let label
      if (isAuto) {
        label = pc.bold(pc.green(`  ${optionNum}. ${model.id} ${pc.dim("(auto)")}`))
      } else if (isDefault) {
        label = pc.bold(pc.cyan(`  ${optionNum}. ${model.id} ${pc.dim("(default)")}`))
      } else {
        label = `  ${optionNum}. ${model.id}`
      }
      console.log(`${label} ${pc.dim(tags)}`)
      modelMap[optionNum] = model.id
    }
    console.log("")
  }

  console.log(`  ${pc.dim(`${optionNum + 1}. Custom model (type your own)`)}`)
  console.log(`  ${pc.dim("S. Skip (use default)")}\n`)

  return { modelMap, optionCount: optionNum, autoModel }
}

async function promptModel(agentName, defaultModel, autoModel) {
  const { modelMap, optionCount, autoModel: auto } = showModelMenu(agentName, defaultModel, autoModel)

  const answer = await prompt(pc.cyan(`  Select model [S/${optionCount + 1}] (default: ${defaultModel}): `))
  const trimmed = answer.trim()

  // Skip or empty → use auto if available, else default
  if (trimmed === "" || trimmed.toLowerCase() === "s") {
    return auto || defaultModel
  }

  const num = parseInt(trimmed, 10)
  if (num >= 1 && num <= optionCount) {
    return modelMap[num]
  }

  if (num === optionCount + 1) {
    const custom = await prompt(pc.cyan("  Enter model (format: provider/model-name): "))
    return custom.trim() || defaultModel
  }

  return auto || defaultModel
}

// ─── Setup flow ──────────────────────────────────────────────────────────────

async function setup() {
  header("Open Agent Harness Setup")

  const projectConfig = loadConfig(CONFIG_PATHS.project)
  const globalConfig = loadConfig(CONFIG_PATHS.global)

  if (!projectConfig && !globalConfig) {
    error("No OpenCode configuration found.")
    info("Run `opencode` first to initialize your project, then run `oah setup` again.")
    process.exit(1)
  }

  const configPath = projectConfig ? CONFIG_PATHS.project : CONFIG_PATHS.global
  const config = projectConfig || globalConfig

  if (config.plugin?.includes("open-agent-harness")) {
    info("open-agent-harness is already registered in your plugin list.")
    const update = await prompt(pc.yellow("  Update model configuration? (y/N): "))
    if (update.trim().toLowerCase() !== "y") {
      success("Setup complete. Configuration unchanged.")
      return
    }
  } else {
    config.plugin = config.plugin || []
    config.plugin.push("open-agent-harness")
  }

  // Step 1: Subscription detection
  const subscriptions = await detectSubscriptions()
  const { models: autoModels, fallbackChains, activeProviders } = autoConfigureModels(subscriptions)

  // Step 2: Agent selection
  const agents = [
    { key: "nexus", label: "Nexus", role: "orchestrator" },
    { key: "quasar", label: "Quasar", role: "architecture/debugging" },
    { key: "pulsar", label: "Pulsar", role: "codebase grep" },
    { key: "nova", label: "Nova", role: "docs lookup" },
    { key: "nebula", label: "Nebula", role: "frontend/UI specialist" },
    { key: "orbit", label: "Orbit", role: "git operations" },
  ]

  const selectedModels = await collectAgentModels(agents, autoModels)

  // Step 3: Confirmation
  const confirmed = await confirmConfiguration(agents, selectedModels, fallbackChains)
  if (!confirmed) {
    info("Setup cancelled. No changes made.")
    return
  }

  // Step 4: Apply
  const opencodeDir = join(process.cwd(), ".opencode")
  await applyConfiguration(config, configPath, selectedModels, fallbackChains, opencodeDir)

  // Step 5: Summary
  showSetupSummary(agents, selectedModels, fallbackChains, activeProviders)
}

async function collectAgentModels(agents, autoModels) {
  section("Configure Agent Models")
  info("Select models for each agent. Press S for auto-configured defaults.")
  dim("You can also type a custom model: anthropic/..., openai/..., etc.")

  const selectedModels = {}
  for (const agent of agents) {
    const defaultModel = DEFAULT_MODELS[agent.key]
    const autoModel = autoModels?.[agent.key]
    selectedModels[agent.key] = await promptModel(`${agent.label} (${agent.role})`, defaultModel, autoModel)
    success(`${agent.label}: ${pc.bold(selectedModels[agent.key])}`)
  }
  return selectedModels
}

async function confirmConfiguration(agents, selectedModels, fallbackChains) {
  section("Review Configuration")
  console.log(`  ${pc.bold("Agent")}         ${pc.bold("Model")}                    ${pc.bold("Fallback Chain")}`)
  console.log(`  ${pc.dim("─".repeat(75))}`)
  for (const agent of agents) {
    const primary = selectedModels[agent.key]
    const chain = fallbackChains?.[agent.key] || [primary]
    const fallbackStr = chain.length > 1
      ? pc.dim(" → " + chain.slice(1).join(" → "))
      : pc.dim(" (no fallback)")
    console.log(`  ${pc.cyan(agent.label.padEnd(14))} ${primary}${fallbackStr}`)
  }
  console.log("")

  const confirm = await prompt(pc.green("  Apply configuration? (Y/n): "))
  return confirm.trim().toLowerCase() !== "n"
}

async function applyConfiguration(config, configPath, selectedModels, fallbackChains, opencodeDir) {
  section("Applying Configuration")

  // Build agent config with fallback chains
  const agentsConfig = {}
  for (const [agent, model] of Object.entries(selectedModels)) {
    const chain = fallbackChains?.[agent] || [model]
    agentsConfig[agent] = {
      model,
      prompt: `.opencode/skills/${agent}/SKILL.md`,
      ...(chain.length > 1 ? { fallback_models: chain.slice(1) } : {}),
    }
  }

  const pluginConfig = {
    $schema: "https://opencode.ai/config.json",
    plugin: ["open-agent-harness"],
    agents: agentsConfig,
    mcp: {
      context7: { enabled: true },
      exa: { enabled: true },
    },
  }

  mkdirSync(opencodeDir, { recursive: true })
  writeFileSync(PLUGIN_CONFIG_PATH, JSON.stringify(pluginConfig, null, 2) + "\n")
  success(`Plugin config written: ${pc.dim(PLUGIN_CONFIG_PATH)}`)

  const skillsCopied = copySkillsToProject(opencodeDir)
  success(`Skills installed: ${pc.dim(`${skillsCopied} skills copied`)}`)

  copyRulesToProject()
  success(`Rules installed: ${pc.dim(".omo/rules/")}`)

  copyCommandsToProject(opencodeDir)
  success(`Commands installed: ${pc.dim(".opencode/command/")}`)

  writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n")
  success(`OpenCode config updated: ${pc.dim(configPath)}`)
}

function showSetupSummary(agents, selectedModels, fallbackChains, activeProviders) {
  section("Setup Complete")

  console.log(`  ${pc.bold("Agents configured:")}`)
  for (const agent of agents) {
    const model = selectedModels[agent.key]
    const chain = fallbackChains?.[agent.key] || [model]
    const fallbackStr = chain.length > 1 ? pc.dim(" → " + chain.slice(1).join(" → ")) : ""
    console.log(`    ${pc.cyan(agent.label.padEnd(14))} ${model}${fallbackStr}`)
  }

  console.log(`\n  ${pc.bold("Active providers:")}`)
  if (activeProviders.length === 0) {
    dim("None — using OpenCode Go defaults")
  } else {
    for (const key of activeProviders) {
      success(SUBSCRIPTION_LABELS[key])
    }
  }

  console.log(`\n  ${pc.dim("Edit models anytime in:")}`)
  console.log(`    ${pc.underline(PLUGIN_CONFIG_PATH)}`)
  console.log(`\n  ${pc.dim("Restart OpenCode to apply changes.")}`)
  console.log(`\n  ${pc.bold(pc.green("Ready to orchestrate."))}\n`)
}

// ─── File copying ────────────────────────────────────────────────────────────

function copySkillsToProject(opencodeDir) {
  const srcSkills = join(HARNESS_ROOT, ".opencode", "skills")
  const destSkills = join(opencodeDir, "skills")
  if (!existsSync(srcSkills)) return 0

  mkdirSync(destSkills, { recursive: true })
  let count = 0
  for (const skill of readdirSync(srcSkills)) {
    const srcSkill = join(srcSkills, skill)
    const destSkill = join(destSkills, skill)
    if (!existsSync(destSkill)) {
      mkdirSync(destSkill, { recursive: true })
      copyDir(srcSkill, destSkill)
      count++
    }
  }
  return count
}

function copyRulesToProject() {
  const srcRules = join(HARNESS_ROOT, ".omo", "rules")
  const destRules = join(process.cwd(), ".omo", "rules")
  if (!existsSync(srcRules)) return
  mkdirSync(destRules, { recursive: true })
  copyDir(srcRules, destRules)
}

function copyCommandsToProject(opencodeDir) {
  const srcCommands = join(HARNESS_ROOT, ".opencode", "command")
  const destCommands = join(opencodeDir, "command")
  if (!existsSync(srcCommands)) return
  mkdirSync(destCommands, { recursive: true })
  copyDir(srcCommands, destCommands)
}

function copyDir(src, dest) {
  for (const entry of readdirSync(src)) {
    const srcPath = join(src, entry)
    const destPath = join(dest, entry)
    if (statSync(srcPath).isDirectory()) {
      mkdirSync(destPath, { recursive: true })
      copyDir(srcPath, destPath)
    } else {
      copyFileSync(srcPath, destPath)
    }
  }
}

// ─── Doctor ──────────────────────────────────────────────────────────────────

async function doctor() {
  header("Open Agent Harness Doctor")

  let issues = 0

  // 1. OpenCode installed
  try {
    const { execSync } = await import("node:child_process")
    const version = execSync("opencode --version", { encoding: "utf8" }).trim()
    success(`OpenCode: ${pc.bold(version)}`)
  } catch {
    error("OpenCode: NOT INSTALLED")
    info("Install: npm i -g opencode")
    issues++
  }

  // 2. Plugin registered
  const projectConfig = loadConfig(CONFIG_PATHS.project)
  const globalConfig = loadConfig(CONFIG_PATHS.global)
  const config = projectConfig || globalConfig

  if (config?.plugin?.includes("open-agent-harness")) {
    success("Plugin: REGISTERED")
  } else {
    error("Plugin: NOT REGISTERED")
    info("Run `oah setup` to register.")
    issues++
  }

  // 3. Config valid
  const pluginConfig = loadConfig(PLUGIN_CONFIG_PATH)
  if (pluginConfig?.agents) {
    success("Plugin config: VALID")
    for (const [agent, cfg] of Object.entries(pluginConfig.agents)) {
      const fallback = cfg.fallback_models
        ? pc.dim(" → " + cfg.fallback_models.join(" → "))
        : ""
      console.log(`    ${pc.cyan(agent.padEnd(14))} ${cfg.model}${fallback}`)
    }
  } else {
    error("Plugin config: NOT FOUND or INVALID")
    info("Run `oah setup` to generate.")
    issues++
  }

  // 4. Skills installed
  const skillsPath = join(process.cwd(), ".opencode", "skills")
  if (existsSync(skillsPath)) {
    const skills = readdirSync(skillsPath)
    const expectedSkills = ["nexus", "quasar", "pulsar", "nova", "nebula", "orbit"]
    const missing = expectedSkills.filter((s) => !skills.includes(s))
    if (missing.length === 0) {
      success(`Skills: ${pc.bold(`${skills.length} installed`)} (${skills.join(", ")})`)
    } else {
      error(`Skills: MISSING ${missing.join(", ")}`)
      issues++
    }
  } else {
    error("Skills: NOT FOUND")
    issues++
  }

  // 5. Rules installed
  const rulesPath = join(process.cwd(), ".omo", "rules")
  if (existsSync(rulesPath)) {
    const rules = readdirSync(rulesPath)
    success(`Rules: ${pc.bold(`${rules.length} installed`)} (${rules.join(", ")})`)
  } else {
    error("Rules: NOT FOUND")
    issues++
  }

  // 6. Models accessible (quick check — just verify config has models)
  if (pluginConfig?.agents) {
    const models = Object.values(pluginConfig.agents).map((a) => a.model)
    const uniqueProviders = [...new Set(models.map((m) => m.split("/")[0]))]
    success(`Models: ${pc.bold(`${models.length} configured`)} across ${pc.bold(uniqueProviders.length)} provider(s): ${uniqueProviders.join(", ")}`)
  }

  console.log(`\n${SEPARATOR}`)
  if (issues === 0) {
    console.log(`  ${pc.bold(pc.green("All good! No issues found."))}`)
  } else {
    console.log(`  ${pc.bold(pc.red(`${issues} issue(s) found.`))}`)
  }
  console.log("")

  process.exit(issues > 0 ? 1 : 0)
}

// ─── Config loader ───────────────────────────────────────────────────────────

function loadConfig(path) {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    return null
  }
}

// ─── Help ────────────────────────────────────────────────────────────────────

function showHelp() {
  console.log(`\n${pc.bold(pc.cyan("open-agent-harness"))} ${pc.dim(`v${VERSION}`)}`)
  console.log(`${pc.dim("Multi-agent orchestration for OpenCode")}\n`)
  console.log(`${pc.bold("Usage:")}`)
  console.log(`  ${pc.cyan("oah setup")}          ${pc.dim("Interactive setup - subscription detection + model selection")}`)
  console.log(`  ${pc.cyan("oah doctor")}         ${pc.dim("Verify installation and configuration")}`)
  console.log(`  ${pc.cyan("oah version")}        ${pc.dim("Show version")}`)
  console.log(`  ${pc.cyan("oah help")}           ${pc.dim("Show this help")}`)
  console.log(`\n${pc.bold("In OpenCode session:")}`)
  console.log(`  ${pc.cyan("/ultrawork <goal>")}  ${pc.dim("Persistent execution until 100% complete")}`)
  console.log(`  ${pc.cyan("/ulw-loop")}          ${pc.dim("Self-referential persistent loop")}`)
  console.log("")
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2)
  const command = args[0]

  switch (command) {
    case "setup":
      await setup()
      break
    case "doctor":
      await doctor()
      break
    case "version":
    case "--version":
    case "-v":
      console.log(`open-agent-harness v${VERSION}`)
      break
    case "help":
    case "--help":
    case "-h":
      showHelp()
      break
    default:
      if (command) console.error(`Unknown command: ${command}`)
      showHelp()
      process.exit(1)
  }
}

main().catch(console.error)
