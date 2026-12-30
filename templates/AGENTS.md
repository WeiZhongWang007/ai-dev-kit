# Project Rules (AGENTS.md)

Read this file before starting any task in this repository.

## 1. Workflow Principles

1. **One task, one source of truth**: All task specs, decisions, gate approvals, and verification evidence live under `.ai-kit/tasks/<task-id>/` (not scattered in chat history).
2. **Define "done" before coding**: Every task must declare numbered acceptance criteria (`AC-01`, `AC-02`, ...) in `goal.md` before implementation starts.
3. **Human decides at gates**: AI drafts, implements, and self-checks; humans approve scope, risky changes, PR merges, and releases.
4. **Independent review**: Code review should happen in a fresh session (ideally a different model) reading only the diff, spec, and test output.
5. **Safe Git defaults**: Never push directly to protected base branches (`main`, `master`, `release`, `preprod`) and never force-push without explicit human approval.
6. **1st mistake → rule, 2nd mistake → check**: Log lessons learned below during `retro`; if the same bug occurs twice, turn it into a test or lint rule.

## 2. Project Setup & Commands

See `.ai-kit/repos/default.md` for build, test, lint, and rollback commands.

## 3. Hard Boundaries

- Never commit real credentials, tokens, or production customer data.
- Never run destructive database or production actions without explicit human confirmation.
- Never weaken or delete failing assertions just to make tests green.

## 4. Lessons Learned (Living Pitfall Log)

<!-- Add one concise line per mistake during retro: `- YYYY-MM-DD: <pitfall> -> <prevention>` -->
