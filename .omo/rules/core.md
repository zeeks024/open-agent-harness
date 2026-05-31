# Core Rules for Open Agent Harness

## Rule: No Type Error Suppression

Never suppress TypeScript errors with `as any`, `@ts-ignore`, or `@ts-expect-error`. Fix the root cause instead.

## Rule: Minimal Bugfix

When fixing bugs, fix minimally. Never refactor while fixing. The scope is the bug fix only.

## Rule: No Empty Catch Blocks

Never write `catch(e) {}` or equivalent empty error handlers. Either handle the error or let it propagate.

## Rule: No Deleting Failing Tests

Never delete failing tests to "pass" a build. Fix the underlying issue instead.

## Rule: Evidence-Based Completion

A task is not complete without evidence:
- File edits: lsp_diagnostics clean on changed files
- Build commands: Exit code 0
- Test runs: Pass (or explicit note of pre-existing failures)
- Delegation: Agent result received and verified

## Rule: Intent Verification

Before implementing, verify the user's true intent. Don't act on literal interpretations when the user's actual goal differs.

## Rule: Parallel by Default

When multiple independent tasks exist, execute them in parallel. Never work sequentially when parallelization is possible.

## Rule: Delegate Specialized Work

Never implement directly when a specialized agent or skill exists. Your value is orchestration, not implementation.

## Rule: Stop After 3 Failures

After 3 consecutive failed fix attempts:
1. STOP all further edits
2. REVERT to last known working state
3. DOCUMENT what was attempted
4. CONSULT Quasar or ask the user

## Rule: No Shotgun Debugging

Never make random changes hoping something works. Each change must have a clear hypothesis.

## Rule: Match Existing Patterns

When the codebase has consistent patterns, follow them. Don't introduce new styles unless the codebase is chaotic.
