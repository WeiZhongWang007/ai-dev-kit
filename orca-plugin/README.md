# ai-dev-kit Orca Sidebar Plugin (Optional)

Optional right-sidebar progress panel for [Orca](https://orca.dev) desktop users of `ai-dev-kit`.

> `ai-dev-kit` works standalone with Claude Code, Codex, Antigravity, or any terminal. This Orca plugin is **100% optional** and self-contained.

## Features

- Automatically detects the focused Orca workspace and matches `.ai-kit/tasks/<id>` against your active Git branch.
- Supports both English and Chinese (`--lang zh`) `ai-dev-kit` templates.
- Displays task tier, inferred step, visual gate pipeline (`kickoff → plan → pr → verify → preprod`), AC pass progress bar, multi-repo Git status, active blockers, and suggested next-session prompt.
- Auto-refreshes when you switch workspaces in Orca.

## Install

```bash
# 1. Validate & test locally (optional)
orca plugin validate ./orca-plugin
orca plugin test ./orca-plugin
orca plugin check ./orca-plugin

# 2. Install into Orca
orca plugin install ./orca-plugin
```

*(Because the worker reads `.ai-kit/` files from your focused workspace, Orca will ask you to approve `workspace:read` and `storage:own` on first load.)*
