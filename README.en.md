# ai-dev-kit

> **Open-source, zero-dependency, spec-driven AI engineering workflow kit**  
> Bring structured task lifecycles, numbered Acceptance Criteria (AC) verification, fresh-session code reviews, and Git safety guardrails to **Claude Code**, **Codex**, and **Antigravity**.

[中文文档](./README.md) | **English**

[![CI](https://github.com/WeiZhongWang007/ai-dev-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/WeiZhongWang007/ai-dev-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-green.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#)

---

## Why ai-dev-kit?

AI writes code fast—what slows projects down is process drift:

1. **Coding before agreeing on goals** — missing non-goals and vague definitions of done.
2. **Context loss across sessions** — switching sessions, models, or teammates breaks continuity.
3. **Self-review blind spots** — the same AI session rubber-stamping its own implementation.
4. **"Looks good" instead of proof** — no item-by-item AC verification or distinction between `auto` and `manual` checks.
5. **Risky Git commands** — accidental force pushes or direct pushes/merges to `main` or `release`.

`ai-dev-kit` solves these with a **minimal Markdown state machine + zero-dependency Node CLI + PreToolUse Git safety hook + 6 workflow skills**, completely independent of any company infrastructure.

---

## Workflow Overview

```text
  [1. kickoff] ──(Gate: kickoff)──▶ [2. plan*] ──(Gate: plan*)──▶ [3. develop]
                                                                        │
                                                                  (Fresh Session)
                                                                        ▼
  [6. retro] ◀──(Gate: preprod**)── [5. verify] ◀──(Gate: pr*)── [4. review*]
```

- `*` Required for `medium` / `large` tasks (or `team` preset); `small` solo tasks streamline to `kickoff → develop → verify`.
- `**` Required only for high-risk `large` tasks (billing, permissions, cross-repo refactors, data migrations).

### Solo vs. Team Presets

| Dimension | `solo` (Default) | `team` |
|-|-|-|
| Small task (<= 1d) gates | `kickoff → verify` | `kickoff → pr → verify` |
| Medium task (2–5d) gates | `kickoff → plan → pr → verify` | `kickoff → plan → pr → verify` |
| Large / high-risk gates | `kickoff → plan → pr → verify → preprod` | `kickoff → plan → pr → verify → preprod` |
| Independent review | Fresh AI session (different model recommended) | Fresh AI session + human reviewer |
| Template languages | `--lang en` (default) or `--lang zh` | `--lang en` or `--lang zh` |

---

## 5-Minute Quickstart

### 1. Install / Link CLI (Node >= 18, 0 dependencies)

```bash
git clone https://github.com/WeiZhongWang007/ai-dev-kit.git
cd ai-dev-kit
npm link        # Optional; skills also fall back to `node <kit-root>/bin/ai-dev-kit.mjs`
ai-dev-kit doctor
```

### 2. Initialize a Project

```bash
cd /path/to/your-project

# Solo project (English templates by default)
ai-dev-kit init

# Or Chinese templates / Team preset
ai-dev-kit init --preset team --lang zh --base-branch main,release
```

### 3. Run Your First Task

```bash
# 1) Scaffold task docs (goal.md, progress.md, and plan.md for medium/large)
ai-dev-kit new auth-login --title "Add OAuth login" --tier medium

# 2) Validate goal.md before kickoff review
ai-dev-kit check auth-login --stage kickoff

# 3) Generate a copy-ready Gate Review Card
ai-dev-kit card auth-login --gate kickoff

# 4) Record approval cleanly (validates prerequisites, appends Gate Log, advances Handoff Header)
ai-dev-kit gate auth-login --gate kickoff --result pass --approver "Alice" --reason "Goal and ACs clear"

# 5) Check status, blockers, and fresh-session handoff prompt anytime
ai-dev-kit status auth-login
ai-dev-kit status --all
```

---

## Multi-Agent Native Plugins

`ai-dev-kit` ships native manifests and PreToolUse hooks for all three hosts:

- **Antigravity**: `.antigravity-plugin/plugin.json` + root `hooks.json`
  ```bash
  agy plugin validate /path/to/ai-dev-kit
  agy plugin install /path/to/ai-dev-kit
  ```
- **Claude Code**: `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json` + `hooks/hooks.json`
  ```bash
  claude --plugin-dir /path/to/ai-dev-kit
  ```
- **Codex**: `.codex-plugin/plugin.json` + `.agents/plugins/marketplace.json`
- **Orca Sidebar Panel (Optional)**: self-contained `orca-plugin/` that displays `.ai-kit/` task progress, gates, AC coverage, and multi-repo Git state right in Orca's sidebar (not required for using `ai-dev-kit`):
  ```bash
  orca plugin install /path/to/ai-dev-kit/orca-plugin
  ```

> Even without `npm link`, all 6 bundled skills automatically fall back to running `node <plugin-root>/bin/ai-dev-kit.mjs`.

---

## CLI Reference

| Command | Description |
|-|-|
| `ai-dev-kit init [--preset solo\|team] [--lang en\|zh]` | Initialize `.ai-kit/kit.config.json`, `repos/default.md`, and `AGENTS.md` |
| `ai-dev-kit new <id> --title "<title>" [--tier small\|medium\|large]` | Create a task folder (`goal.md`, `progress.md`, and `plan.md` when needed) |
| `ai-dev-kit status [id\|path] [--all] [--json] [--html [file]]` | Show step, gates, AC summary, multi-repo Git state, or export a standalone HTML dashboard (`--html`) |
| `ai-dev-kit check [id\|path] [--stage auto\|kickoff\|plan\|verify\|all]` | Hard-validate placeholders, gate ordering, and AC verification coverage |
| `ai-dev-kit card [id\|path] --gate <kickoff\|plan\|pr\|verify\|preprod>` | Render a Markdown Gate Review Card (with auto-computed 5-point self-check for `verify`) |
| `ai-dev-kit gate [id\|path] --gate <g> --result <pass\|reject> --approver "<name>"` | Validate prerequisites, append Gate Log row, and advance Handoff Header |
| `ai-dev-kit upgrade-tier [id\|path] --to <medium\|large> [--reason "..."]` | Upgrade task tier mid-flight, scaffold `plan.md` with existing ACs, and append Change Log |
| `ai-dev-kit doctor [--json]` | Check Node, Git, optional `gh`/`glab`, workspace config, and detected AI hosts |

---

## Git Guardrails (`hooks/git-guard.mjs`)

Blocks dangerous Git commands before execution (configured via `.ai-kit/kit.config.json`):

- Force pushes (`-f`, `--force`, `--force-with-lease`, `+refspec`)
- Direct pushes to protected base branches (`main`, `master`, `release`, `preprod`, including `HEAD:main`, bare `git push` while on a protected branch, `--all`, `--mirror`)
- Deleting remote protected branches (`--delete` or `:main`)
- Direct local `git merge` while checked out on a protected base branch

---

## License

[MIT](./LICENSE)
