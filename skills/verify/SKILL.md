---
name: verify
description: Verify every numbered Acceptance Criterion (AC-xx) with real evidence, keep auto vs manual verification honest, pass hard doc checks, and generate the 5-point Gate verify card.
---

# Verify Skill

Prove—item by item—that every Acceptance Criterion in `goal.md` actually works in practice.

> **CLI Resolution**: Use `ai-dev-kit <cmd>` if available in `PATH`; otherwise run `node <plugin-root>/bin/ai-dev-kit.mjs <cmd>` (two levels up from this `SKILL.md`) or `npx --yes ai-dev-kit <cmd>`.

## Hard Rules

- **Every `AC-xx` in `goal.md` must have an explicit result in `progress.md`**: `pass`, `fail`, or `pending`.
- **Never mark a `manual` AC as human-verified without the user confirming it.** Prepare exact steps, commands, or URLs so the user can verify quickly, then record their confirmation.
- **Any `fail` AC immediately blocks closing**: fix in `develop`, re-test, and re-verify.
- **Zero `pending` ACs allowed** when requesting Gate `verify`.

## Workflow

1. **Check Prerequisites**
   - Run `ai-dev-kit status <task-id>` to confirm earlier gates (`kickoff`, and `plan`/`pr` if required by tier) are `pass`.
   - Read every `AC-xx` in `goal.md` and compare against `progress.md` (`## Verification (AC Results)`).

2. **Execute Automated Verification (`auto` ACs)**
   - Run the exact test suite, CLI check, API smoke test, or E2E check mapped to each `auto` AC.
   - Record in `progress.md`:
     - `Result`: `pass` or `fail`
     - `Verified By`: e.g. `AI (npm test)` or CI run ID
     - `Evidence`: exact command + observed result / test case name

3. **Coordinate Human Verification (`manual` ACs)**
   - For UI, UX, or external-environment `manual` ACs:
     - First run your own local sanity check (check loading, empty, error, and happy states) so obvious defects are fixed before asking the user.
     - Present a concise checklist to the user with exact steps and expected results.
     - Once the user confirms each item, record `Result: pass`, `Verified By: <User Name>`, and `Evidence: <date / screenshot path / note>`.

4. **Run Hard Validation & Generate 5-Point Card**
   - Run:
     `ai-dev-kit check <task-id> --stage verify`
   - Fix every reported error (missing ACs, unresolved `<TODO>`, missing self-test/review, pending or failed ACs).
   - Run:
     `ai-dev-kit card <task-id> --gate verify`
   - Review all 5 auto-computed self-check answers with the user and wait for explicit Gate `verify` approval, then record it via:
     `ai-dev-kit gate <task-id> --gate verify --result pass --approver "<user>" --reason "<reason>"`
