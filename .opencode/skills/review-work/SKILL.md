# Review Work - Post-Implementation Review

Post-implementation review orchestrator. Launches parallel verification agents to ensure code quality before delivery.

## When to Use

- After completing any significant implementation work
- Before marking a feature as "done"
- Before delivering final answer to user
- After refactoring or major changes
- Triggers: "review work", "review my work", "review changes", "QA my work", "verify implementation", "check my work", "validate changes", "post-implementation review"

## Review Checklist

### 1. Goal Verification
- Does the implementation match the user's original request?
- Are all explicit requirements met?
- Are implicit requirements addressed?

### 2. Code Quality
- Does the code follow existing patterns in the codebase?
- Are there any code smells, AI slop, or unnecessary abstractions?
- Is the code readable and maintainable?
- No `as any`, `@ts-ignore`, `@ts-expect-error` suppressions?

### 3. Security Check
- Any exposed secrets, API keys, credentials?
- Input validation in place?
- No obvious injection vulnerabilities?

### 4. Hands-On QA
- Do changed files have clean LSP diagnostics?
- Does the build pass?
- Do tests pass (or are pre-existing failures noted)?
- Edge cases handled?

### 5. Context Mining
- Check git diff for unintended changes
- Verify no unrelated files were modified
- Confirm commit scope is appropriate

## Workflow

1. Announce review is starting
2. Run all 5 checks in parallel where possible
3. Collect findings
4. If issues found: fix and re-review
5. If all clear: report "Review passed"
6. If critical issues: report findings and recommend fixes

## Anti-Patterns

- NEVER skip review on multi-file changes
- NEVER mark work complete without verification
- NEVER ignore pre-existing failures without noting them
- NEVER review your own work without systematic checklist
