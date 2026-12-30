---
name: develop
description: Implement code strictly according to approved goal.md and plan.md on a feature branch, record scope changes transparently, run real self-tests, and keep progress.md handoff state current.
---

# Develop Skill

Execute implementation cleanly on a feature branch, backed by real tests and traceable progress.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## Hard Guardrails

- **Never code before prerequisite gates pass**: `kickoff` must be `pass` (and `plan` must be `pass` for `medium`/`large`).
- **Never commit or push directly to protected base branches** (`main`, `master`, `release`, `preprod`).
- **Never force-push, delete remote branches, or merge PRs without explicit user approval.**
- **Never hardcode secrets, tokens, or real customer PII** in code, tests, or docs.

## Workflow

1. **Sync Context & Branch**
   - Run `ai-dev-kit status <task-id>` to confirm prerequisite gates and target branch.
   - Read `AGENTS.md`, `.ai-kit/repos/*.md`, `goal.md`, and `plan.md` (if present).
   - Switch to or create the task feature branch from the latest base branch (e.g. `git checkout -b feat/<task-id>`).
   - Update `progress.md` (`## Handoff Header`) with `Current Step: develop` and branch status.

2. **Implement Incrementally**
   - Follow `plan.md` and existing repo conventions.
   - Keep diffs focused on In-Scope items; avoid unrelated refactors.
   - Add or update automated tests for every `auto` AC in `goal.md`.

3. **Handle Mid-Flight Changes Transparently**
   - If you discover a needed change to scope, public contracts, architecture, or impacted repos:
     - **Stop** and present a short Change Confirmation summary to the user.
     - If a `small` task grows in complexity/risk (or `medium` touches money/permissions/migrations), run:
       `ai-dev-kit upgrade-tier <task-id> --to <medium|large> --reason "<reason>"`
     - Update `goal.md` / `plan.md` first, log a row in `progress.md` (`## Change Log`), and re-confirm Gate `plan` if architecture or shared contracts changed.

4. **Run Real Self-Tests**
   - Execute the repository's build, lint, and test commands from `.ai-kit/repos/*.md`.
   - Fix all failures before moving on. Do not weaken assertions just to make tests pass.
   - Record the **exact command(s), pass/fail counts, and changed files summary** in `progress.md` (`## Development & Self-Test`).

5. **Prepare for Handoff**
   - Update `progress.md` (`## Handoff Header`):
     - If `pr` gate is required, set `Current Step: review` and instruct the user to open a **fresh session** for independent review.
     - Otherwise (small solo task), set `Current Step: verify` and proceed to the `verify` skill.
   - Run `ai-dev-kit status <task-id>` to verify zero blockers for the current stage.
