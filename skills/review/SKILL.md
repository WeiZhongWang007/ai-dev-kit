---
name: review
description: Perform an independent, fresh-session code review against goal.md, plan.md, AGENTS.md, and git diff, categorize findings by severity, and prepare Gate pr approval.
---

# Independent Review Skill

Catch defects, contract drift, and hidden risks from an **independent perspective**.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## Core Principle

**Authors do not self-approve their own code.**
- Always run this skill in a **fresh AI session** (and ideally a different model from the one that wrote the code).
- If you are the same session that just authored the implementation, warn the user and advise opening a fresh session using the prompt from `ai-dev-kit status <task-id>`.

## Workflow

1. **Gather Ground Truth (Read-Only First)**
   - Run `ai-dev-kit status <task-id>`.
   - Read `AGENTS.md`, `goal.md`, `plan.md` (if present), and `progress.md`.
   - Inspect the full diff against the base branch:
     `git diff <base>...HEAD --stat` and `git diff <base>...HEAD`.

2. **Review Across 5 Lenses**
   - **Goal & AC Alignment**: Does the diff satisfy every AC without unapproved scope creep?
   - **Correctness & Edge Cases**: Null/empty inputs, error paths, concurrency/idempotency, boundary conditions.
   - **Security & Secrets**: Auth checks, injection risks, hardcoded secrets/tokens, sensitive logs.
   - **Tests & Evidence**: Are tests testing real behavior (not mocked away or loosened)? Do self-test results match the code?
   - **Maintainability & Reuse**: Any duplicated logic, dead code, or violation of `AGENTS.md` pitfalls?

3. **Report Structured Findings**
   - Group every finding by severity with exact `file:line` references:
     - **Blocking**: Must fix before merge (bugs, broken ACs, security issues, missing critical tests).
     - **Major**: Strongly recommended fix (fragile edge cases, poor error handling, contract mismatch).
     - **Nit**: Optional polish (naming, minor readability).
   - If there are zero blocking/major findings, state that clearly and note any residual risks or untested areas.

4. **Record Review & Gate `pr`**
   - Update `progress.md` (`## Independent Review`) with:
     - Reviewer / Session (e.g. `Fresh session (Model X)` or human reviewer name)
     - PR Link (if opened)
     - Findings & Resolution summary
   - If blocking issues exist, return to `develop` to fix and re-verify.
   - Once clean, run `ai-dev-kit card <task-id> --gate pr` and present it to the user for Gate `pr` approval. After approval, record it via:
     `ai-dev-kit gate <task-id> --gate pr --result pass --approver "<user>" --reason "<reason>"`
   - Do not merge the PR unless the user explicitly approves.
