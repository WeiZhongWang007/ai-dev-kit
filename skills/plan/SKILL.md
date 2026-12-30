---
name: plan
description: Design the technical architecture, verify code reuse opportunities, specify contracts and edge cases, map every AC to a concrete test, and prepare Gate plan approval for medium and large tasks.
---

# Plan Skill

Turn an approved `goal.md` into a concrete, low-risk `plan.md` before writing production code.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## When to Use

- Required for all `medium` and `large` tasks after Gate `kickoff` passes.
- Optional for `small` tasks when complexity grows mid-way (run `ai-dev-kit upgrade-tier <task-id> --to medium` to scaffold `plan.md` with existing ACs).

## Workflow

1. **Verify Prerequisite**
   - Run `ai-dev-kit status <task-id>` and confirm Gate `kickoff` is `pass`.
   - Read `goal.md`, `AGENTS.md`, and relevant `.ai-kit/repos/*.md` profiles.

2. **Inspect Codebase Before Designing (Reuse First)**
   - Search existing modules, utilities, schemas, and tests in the target repo(s).
   - Explicitly note what existing code will be reused and why any new abstraction is justified.

3. **Author `plan.md`**
   - Create `plan.md` if it does not exist yet (from `templates/task/plan.md` or by upgrading tier).
   - Fill out all sections with zero `<TODO>` placeholders:
     - **Plan Summary**: 1–2 sentences summarizing the approach.
     - **Architecture & Data Flow**: Components, state transitions, read/write paths.
     - **Reuse & Impacted Files / Repos**: Exact modules/files to touch and reuse notes.
     - **Shared Contracts & Edge Cases**: API/CLI/schema signatures, empty/invalid inputs, idempotency, error recovery.
     - **Test Matrix (Mapped to AC)**: Every `AC-xx` from `goal.md` mapped to a concrete test type, file/command, and expected result.
     - **Risks & Rollback**: Key risks and a clear rollback strategy (feature flag, revert, migration rollback).

4. **Update Handoff Header**
   - Update `progress.md` (`## Handoff Header`) to set `Current Step: plan` and `Next Step: Gate plan approval`.

5. **Validate & Request Gate `plan` Approval**
   - Run:
     `ai-dev-kit check <task-id> --stage plan`
   - Fix all errors and address any unmapped AC warnings.
   - Generate the review card:
     `ai-dev-kit card <task-id> --gate plan`
   - Present the card to the user and **stop**. Wait for explicit Gate `plan` approval before coding, then record it via:
     `ai-dev-kit gate <task-id> --gate plan --result pass --approver "<user>" --reason "<reason>"`
