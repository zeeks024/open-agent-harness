# init-deep

**Description**: Generate hierarchical AGENTS.md files across the project structure.

**Usage**: `/init-deep`

**Behavior**:

1. **Scan the project structure**
   - Walk the directory tree starting from the project root
   - Identify major modules/directories (those with source files, configs, or tests)
   - Skip `node_modules`, `dist`, `build`, `.git`, `coverage`, `.next`, `.turbo`, and other build/cache directories

2. **Create root AGENTS.md**
   - Generate `AGENTS.md` at the project root
   - Include: project overview, architecture summary, tech stack, key directories, entry points, and build commands
   - Document global patterns, conventions, and coding standards

3. **Create module-level AGENTS.md files**
   - For each significant module/directory, create an `AGENTS.md` with:
     - Module purpose and responsibilities
     - Key files and their roles
     - Architecture notes (patterns used, design decisions)
     - Dependencies (internal and external)
     - Common patterns and conventions specific to the module
     - Testing approach for the module

4. **Content guidelines**
   - Keep each AGENTS.md concise (under 200 lines)
   - Use clear headings and structured lists
   - Include file paths relative to the AGENTS.md location
   - Note any gotchas, edge cases, or historical decisions
   - Reference related modules and their AGENTS.md files

5. **Update existing files**
   - If an AGENTS.md already exists, update it rather than overwriting
   - Preserve any manually-added notes or annotations
   - Add a "Last updated" timestamp

**When to use**:
- Starting work on a large, unfamiliar codebase
- After major architectural changes
- When onboarding new agents to the project
- Before delegating complex multi-module tasks
