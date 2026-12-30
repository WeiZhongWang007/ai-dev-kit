---
name: kickoff
description: Clarify requirements, run a 3-question sanity check, size the task tier (small/medium/large), define numbered acceptance criteria (AC-xx), and prepare Gate kickoff approval before any coding begins.
---

# Kickoff Skill

Define **what problem we are solving and how we will prove it works** before writing a single line of code.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## When to Use

- Starting a new feature, bugfix, or refactor.
- Requirements are still vague, un-scoped, or lack measurable Acceptance Criteria.

## Workflow

1. **Check workspace setup**
   - Look for `.ai-kit/kit.config.json` (or `kit.config.json`) and `AGENTS.md`.
   - If not initialized yet, ask the user whether to run:
     `ai-dev-kit init --preset solo` (add `--lang zh` for Chinese templates, or `--preset team`).

2. **Clarify in one focused round**
   - Ask at most 3–5 concise questions covering: target user/problem, non-goals, edge cases, and tier sizing.
   - Do not guess critical product or contract decisions silently.

3. **Run the 3-Question Sanity Check**
   - Is this a real, validated problem?
   - Can we extend an existing flow or component instead of building from scratch?
   - Is the end-to-end user scenario closed (no dangling half-finished UX or unowned follow-ups)?
   - Record the conclusion as `pass`, `partial`, or `block`. If `block`, stop and discuss with the user.

4. **Classify the Task Tier**
   - `small` (<= 1 day, isolated change, low risk): gates `kickoff -> verify` (solo) or `kickoff -> pr -> verify` (team).
   - `medium` (2–5 days, multi-module, schema/API or auth change): gates `kickoff -> plan -> pr -> verify`.
   - `large` (> 5 days, billing/money/permissions/cross-repo architecture): gates `kickoff -> plan -> pr -> verify -> preprod`.
   - Rule of thumb: money/billing/inventory/data-migration -> always `large`; permissions/auth -> at least `medium`.

5. **Scaffold & Author `goal.md`**
   - Run:
     `ai-dev-kit new <task-id> --title "<short title>" --tier <small|medium|large>`
   - Fill out `goal.md` completely (remove every `<TODO>` placeholder):
     - Problem, Sanity Check, In Scope & Non-Goals, Success Metric.
     - Numbered Acceptance Criteria (`AC-01`, `AC-02`, ...) using `Given/Precondition -> Action -> Observable Result`, each tagged `auto` or `manual`.
   - Mirror the exact same `AC-xx` IDs into `progress.md` (`## Verification (AC Results)`) with initial status `pending`.

6. **Validate & Request Gate `kickoff` Approval**
   - Run:
     `ai-dev-kit check <task-id> --stage kickoff`
   - Fix all reported errors until the check exits `0`.
   - Generate the review card:
     `ai-dev-kit card <task-id> --gate kickoff`
   - Present the card to the user and **stop**. Do not write production code until the user approves Gate `kickoff`. Once approved, record it via:
     `ai-dev-kit gate <task-id> --gate kickoff --result pass --approver "<user>" --reason "<reason>"`
