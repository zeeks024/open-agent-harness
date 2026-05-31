# ultrawork

**Description**: Activate ultrawork mode - persistent execution that doesn't stop until the task is 100% complete.

**Usage**: `/ultrawork <goal>` or just type `ultrawork` in your prompt

**Behavior**:
1. Break down the goal into atomic tasks
2. Create a todo list
3. Execute each task with verification
4. Fix any issues found during verification
5. Repeat until all todos are completed

**Key difference from normal mode**: The agent will NOT stop at partial completion. It will continue working until every aspect of the goal is achieved and verified.

**When to use**:
- Multi-step features that need end-to-end completion
- Refactoring that spans multiple files
- Bug fixes that require verification
- Any task where partial completion is unacceptable
