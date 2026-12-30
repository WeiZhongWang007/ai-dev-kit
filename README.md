# ai-dev-kit

> **开源、零依赖、规范驱动（Spec-Driven）的 AI 工程化协作套件**  
> 让个人开发者与工程团队在 **Claude Code / Codex / Antigravity** 中拥有统一的任务闭环、AC 验收约束、独立评审机制与 Git 安全护栏。

**中文** | [English](./README.en.md)

[![CI](https://github.com/WeiZhongWang007/ai-dev-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/WeiZhongWang007/ai-dev-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-green.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#)

---

## 为什么做 ai-dev-kit？

用 AI 写代码很快，但真正让项目失控的往往不是编码速度，而是：

1. **需求没想清楚就开写** —— 改到一半才发现目标跑偏、缺少非目标约束。
2. **上下文一长就失忆** —— 换会话、换模型、换电脑后进度全靠翻聊天记录。
3. **自己写的代码自己夸** —— 同一会话自审容易出现盲区，隐蔽 Bug 带到主干。
4. **“差不多好了”代替验收** —— 缺少逐条可验证的验收标准（AC），自动化和人工边界模糊。
5. **AI 误操作高危 Git 命令** —— 误 `push --force` 或直推 `main`/`release`。

`ai-dev-kit` 用 **极简 Markdown 状态机 + 零依赖 Node CLI + PreToolUse Git 安全钩子 + 6 个通用技能** 解决以上 5 个问题，且**不绑定任何公司内部工具、IM、CI 或云平台**。

---

## 核心工作流

```text
  [1. kickoff] ──(Gate: kickoff)──▶ [2. plan*] ──(Gate: plan*)──▶ [3. develop]
                                                                        │
                                                                  (Fresh Session)
                                                                        ▼
  [6. retro] ◀──(Gate: preprod**)── [5. verify] ◀──(Gate: pr*)── [4. review*]
```

- `*` 仅 `medium` / `large` 任务或 `team` 预设必需；`small` 个人任务自动精简为 `kickoff → develop → verify`。
- `**` 仅 `large` 高风险任务（涉及资金、权限、跨仓重构、数据迁移等）要求 `preprod` 预发关口。

### 个人（Solo） vs 团队（Team）预设

| 维度 | `solo` 预设（默认） | `team` 预设 |
|-|-|-|
| 小任务（≤ 1 天）关口 | `kickoff → verify` | `kickoff → pr → verify` |
| 中任务（2–5 天）关口 | `kickoff → plan → pr → verify` | `kickoff → plan → pr → verify` |
| 大任务（高风险/跨仓）关口 | `kickoff → plan → pr → verify → preprod` | `kickoff → plan → pr → verify → preprod` |
| 独立评审 | 要求新会话（推荐换模型） | 要求新会话 + 外部/人工 Reviewer |
| 文档存放模式 | `embedded`（默认，项目内 `.ai-kit/`） | 支持 `embedded` 或 `records`（独立记录仓） |

---

## 5 分钟快速上手

### 1. 环境要求

- Node.js `>= 18`（零第三方运行时依赖，直接执行）
- Git

### 2. 安装 / 链接 CLI

```bash
git clone https://github.com/WeiZhongWang007/ai-dev-kit.git
cd ai-dev-kit
npm link        # 全局获得 `ai-dev-kit` 命令（或直接用 node ./bin/ai-dev-kit.mjs）
ai-dev-kit doctor
```

### 3. 在你的项目中初始化

```bash
cd /path/to/your-project

# 个人项目（默认 solo + embedded；加 --lang zh 生成中文任务模板）
ai-dev-kit init --lang zh

# 或团队项目
ai-dev-kit init --preset team --lang zh --provider github --base-branch main,release
```

初始化会在项目中生成：

```text
your-project/
├── AGENTS.md                 # AI 开工必读规则 + 持续沉淀的踩坑记录
└── .ai-kit/
    ├── kit.config.json       # 预设、分级关口、Git 保护分支配置
    ├── repos/
    │   └── default.md        # 启动、测试、构建、回滚命令档案
    └── tasks/                # 每个任务一个目录（goal.md / plan.md / progress.md）
```

### 4. 跑通第一个任务

```bash
# 1) 创建任务骨架
ai-dev-kit new auth-login --title "Add OAuth login" --tier medium

# 2) 补齐 .ai-kit/tasks/auth-login/goal.md 后做硬校验
ai-dev-kit check auth-login --stage kickoff

# 3) 生成可复制的关口审核卡（发给自己/团队确认）
ai-dev-kit card auth-login --gate kickoff

# 4) 审批通过后一键记录关口并自动推进交接头
ai-dev-kit gate auth-login --gate kickoff --result pass --approver "Alice" --reason "目标和 AC 清晰"

# 5) 随时查看状态、阻塞项与下一会话接力提示词
ai-dev-kit status auth-login

# 6) 列出当前项目全部任务
ai-dev-kit status --all
```

---

## 多 AI 平台原生插件接入

`ai-dev-kit` 同时内置了 **Claude Code**、**Codex**、**Antigravity** 三端原生插件清单与 PreToolUse Hook 配置：

### Antigravity CLI (`agy`)

```bash
# 校验插件结构
agy plugin validate /path/to/ai-dev-kit

# 本地安装插件（具体命令以当前 agy 版本为准）
agy plugin install /path/to/ai-dev-kit
```

### Claude Code

仓库已内置 `.claude-plugin/plugin.json`、`.claude-plugin/marketplace.json` 与 `hooks/hooks.json`：

```bash
# 本地加载测试
claude --plugin-dir /path/to/ai-dev-kit
```

### Codex

仓库已内置 `.codex-plugin/plugin.json` 与 `.agents/plugins/marketplace.json`，可直接作为本地插件目录加载，或在 `~/.codex` 中引用 `skills/` 与 `hooks/git-guard.mjs`。

### Orca 侧边栏进度面板（可选）

如果你使用 Orca 客户端，仓库还提供完全可选、自包含的 `orca-plugin/` 侧边栏插件（实时读取 `.ai-kit/` 显示关口进度、AC 完成度、多仓状态与阻塞项，**不使用 Orca 完全不影响套件任何功能**）：

```bash
orca plugin install /path/to/ai-dev-kit/orca-plugin
```

---

## CLI 命令一览

| 命令 | 说明 |
|-|-|
| `ai-dev-kit init [--preset solo\|team] [--lang en\|zh]` | 初始化 `.ai-kit/kit.config.json`、`repos/default.md` 与 `AGENTS.md`（支持中英模板） |
| `ai-dev-kit new <id> --title "<title>" [--tier small\|medium\|large]` | 创建任务目录（自动按分级生成 `goal.md`、`plan.md`、`progress.md`） |
| `ai-dev-kit status [id\|path] [--all] [--json] [--html [file]]` | 诊断步骤、关口、AC 进度与多仓 Git 状态；`--html` 一键导出零依赖单文件可视化看板 |
| `ai-dev-kit check [id\|path] [--stage auto\|kickoff\|plan\|verify\|all] [--json]` | 硬校验占位符、关口顺序、AC 一一对应关系与验证结果（失败返回退出码 `1`） |
| `ai-dev-kit card [id\|path] --gate <kickoff\|plan\|pr\|verify\|preprod>` | 输出带自动核算（含 `verify` 五问自查）的 Markdown 关口审核卡 |
| `ai-dev-kit gate [id\|path] --gate <g> --result <pass\|reject> --approver "<name>"` | 校验前置条件、自动写入关口记录并推进 `progress.md` 交接头 |
| `ai-dev-kit upgrade-tier [id\|path] --to <medium\|large> [--reason "..."]` | 任务中途变复杂时一键升档：更新 `goal.md`、自动生成带 AC 的 `plan.md` 并记入变更记录 |
| `ai-dev-kit doctor [--json]` | 检查 Node、Git、可选 `gh`/`glab`、项目配置及已安装的 AI 宿主环境 |

> **零配置兜底**：即使未执行 `npm link`，所有内置 Skill 也会在找不到全局 `ai-dev-kit` 时自动降级调用插件目录的 `node <kit-root>/bin/ai-dev-kit.mjs`。

---

## 内置技能（Skills）

| 技能 | 阶段 | 核心职责 |
|-|-|-|
| `kickoff` | 立项 | 3 问合理性自检、任务定档、定义编号 `AC-xx` 与非目标、出 `kickoff` 审核卡 |
| `plan` | 技术方案 | 先查复用再设计、写清契约/边界/AC 测试矩阵/回滚方案、出 `plan` 审核卡 |
| `develop` | 开发自测 | 特性分支编码、范围变更走 `Change Log`、跑真实测试并回填自测结果 |
| `review` | 独立评审 | 强制新会话（推荐换模型）按 5 个维度审查 `git diff`，输出分级问题清单 |
| `verify` | 逐条验收 | 区分 `auto`/`manual` AC 逐条落证据、杜绝 AI 替人签字、生成五问验收卡 |
| `retro` | 复盘沉淀 | 记录发布提交与实际耗时，把高价值踩坑提炼回 `AGENTS.md` |

---

## Git 安全护栏（`hooks/git-guard.mjs`）

PreToolUse Hook 在 AI 执行 Shell 命令前自动拦截高危 Git 操作，规则读取自 `.ai-kit/kit.config.json`：

- 拦截 `git push -f` / `--force` / `--force-with-lease` / `+refspec` 强推
- 拦截向保护分支（默认 `main`, `master`, `release`, `preprod`）的直接 `git push`（包含 `HEAD:main`、当前在 `main` 分支执行裸 `git push`、`--all` / `--mirror`）
- 拦截删除远程保护分支（`git push --delete origin main`、`git push origin :main`）
- 拦截在保护分支上直接执行本地 `git merge`

同时兼容 Claude Code / Codex（`hookSpecificOutput.permissionDecision: "deny"`）与 Antigravity（`--agy` 模式返回 `decision: "block"` + exit code `2`）。

---

## 目录结构

```text
ai-dev-kit/
├── .claude-plugin/          # Claude Code 插件与 marketplace 清单
├── .codex-plugin/           # Codex 插件清单
├── .agents/plugins/         # Codex marketplace 清单
├── .antigravity-plugin/     # Antigravity 插件清单
├── bin/
│   └── ai-dev-kit.mjs       # CLI 总入口
├── hooks/
│   ├── hooks.json           # Claude Code / Codex Hook 声明
│   └── git-guard.mjs        # Git 高危操作拦截脚本
├── hooks.json               # Antigravity Hook 声明
├── skills/                  # 6 个核心工作流技能
│   ├── kickoff/SKILL.md
│   ├── plan/SKILL.md
│   ├── develop/SKILL.md
│   ├── review/SKILL.md
│   ├── verify/SKILL.md
│   └── retro/SKILL.md
├── templates/               # 配置、AGENTS.md、仓库档案与任务文档模板
├── tools/                   # init / new-task / status / check / card / doctor
├── tests/                   # Node 原生测试套件
├── package.json
├── LICENSE
└── README.md
```

---

## 本地运行测试

```bash
npm test
npm run doctor
```

---

## License

[MIT](./LICENSE)
