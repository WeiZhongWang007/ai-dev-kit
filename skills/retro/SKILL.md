---
name: retro
description: Close out a shipped task by recording release details and actual effort, distilling recurring pitfalls into AGENTS.md, and marking the task complete.
---

# Retro Skill

Close the loop after shipping so every mistake or discovery makes future tasks faster and safer.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## When to Use

- After Gate `verify` (and Gate `preprod` for `large` tasks) has passed and the change is merged/released.

## Workflow

1. **Verify Readiness to Close**
   - Run `ai-dev-kit status <task-id>` and confirm all required gates for the task's tier are `pass`.
   - Confirm there are no unresolved blockers or uncommitted doc updates.

2. **Record Release & Effort**
   - Update `progress.md` (`## Release & Retro`) with:
     - Release Date / Commit (or tag / PR merge SHA)
     - Actual Effort vs. initial estimate in `goal.md`
     - What Went Well (1–3 concrete bullets)
     - Lessons to Promote to `AGENTS.md` (or `None`)

3. **Promote Reusable Pitfalls (Keep It Lean)**
   - Review any surprises, environment gotchas, or review findings from this task.
   - Only promote lessons that will genuinely help **future tasks** in this repo:
     - Repo-specific build/test/deploy gotchas -> `.ai-kit/repos/<repo>.md`
     - Cross-cutting workflow or engineering guardrails -> `AGENTS.md` (`## Pitfall Log`)
   - Keep each rule to 1–2 crisp lines. If a mistake happened twice, consider adding an automated check or test instead of another prose rule.

4. **Finalize Handoff Header**
   - Update `progress.md` (`## Handoff Header`):
     - `Current Step: done`
     - `Doing: Completed and archived`
     - `Blockers: None`
     - `Next Step: None`
   - Run `ai-dev-kit check <task-id> --stage all` and `ai-dev-kit status <task-id>` to confirm a clean green closeout.
