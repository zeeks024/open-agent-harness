# start-work

**Description**: Prometheus-style interview planning - build a detailed plan before any implementation.

**Usage**: `/start-work` or describe the feature/task you want to plan

**Behavior**:

1. **Interview the user**
   - Ask clarifying questions about the feature or task
   - Understand the desired outcome and success criteria
   - Identify the target audience or users of the feature

2. **Explore scope and constraints**
   - Ask about:
     - What is in scope vs out of scope?
     - Are there technical constraints (performance, compatibility, dependencies)?
     - What are the edge cases and error conditions?
     - Are there existing patterns or conventions to follow?
     - What is the timeline or priority?
     - Are there any hidden assumptions or unstated requirements?

3. **Identify ambiguities**
   - Point out unclear or contradictory requirements
   - Ask for clarification on vague terms ("fast", "simple", "robust")
   - Surface hidden assumptions that could derail implementation
   - Challenge requirements that seem unnecessary or overly complex

4. **Build a detailed plan**
   - Break the work into atomic, verifiable steps
   - Identify dependencies between steps
   - Note potential risks and mitigation strategies
   - Define acceptance criteria for each step
   - Estimate complexity (low/medium/high) for each step

5. **Get user confirmation**
   - Present the plan to the user
   - Ask for approval before proceeding to implementation
   - Allow the user to modify scope, priorities, or approach
   - Only begin implementation after explicit confirmation

**Key principles**:
- No implementation until the plan is approved
- Ask questions early, not during implementation
- Surface risks before they become problems
- The plan should be detailed enough that any agent could execute it
- Challenge assumptions, don't just accept requirements at face value

**When to use**:
- Starting a new feature from scratch
- Complex tasks with unclear requirements
- Tasks that span multiple files or modules
- When you want to avoid costly rework
- Before delegating work to subagents
