# refactor

**Description**: Intelligent refactoring with analysis, planning, execution, and verification.

**Usage**: `/refactor <target>` or describe the refactoring goal

**Behavior**:

1. **Analyze the target**
   - Use LSP diagnostics to identify errors, warnings, and code issues in the target file/module
   - Use AST-grep to find structural patterns, code smells, and duplication
   - Identify:
     - Duplicated code blocks
     - Long functions or files
     - Tight coupling between modules
     - Violations of SOLID principles
     - Unused imports, variables, or functions
     - Inconsistent naming or style
     - Missing error handling

2. **Plan refactoring steps**
   - Create a detailed todo list of refactoring steps
   - Order steps by dependency (inner changes before outer)
   - Identify potential risks and rollback points
   - Estimate the scope of each step

3. **Execute refactoring**
   - Work through the todo list one step at a time
   - Use LSP rename for safe symbol renaming
   - Use AST-grep replace for structural transformations
   - Preserve all existing functionality
   - Keep changes atomic and reversible
   - Update imports and exports as needed

4. **Verify the refactoring**
   - Run LSP diagnostics on all changed files - must be clean
   - Run the build to ensure compilation succeeds
   - Run existing tests to verify no regressions
   - Check that the public API is unchanged (unless intentional)
   - Verify no new code smells were introduced

5. **Document changes**
   - Summarize what was refactored and why
   - Note any breaking changes or migration steps
   - Update relevant AGENTS.md files if architecture changed

**Key principles**:
- Never break existing functionality
- Make one change at a time and verify
- Prefer small, incremental improvements over big-bang refactoring
- If tests exist, they must pass after refactoring
- If no tests exist, suggest adding them for the refactored code

**When to use**:
- Cleaning up technical debt
- Improving code organization
- Extracting reusable components
- Simplifying complex logic
- Standardizing patterns across the codebase
