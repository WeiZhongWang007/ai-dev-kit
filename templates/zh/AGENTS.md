# 项目协作规范（AGENTS.md）

> AI 每次开工前必须先读本文件，以及 `.ai-kit/kit.config.json` 和对应 `.ai-kit/repos/*.md`。

## 1. 工作流原则

1. **先定目标再写代码**：所有任务都从 `.ai-kit/tasks/<task-id>/goal.md` 起步，并写清编号验收标准（`AC-01`、`AC-02`…）。
2. **按风险分级，不过度设计**：
   - `small`（小任务，≤ 1 天）：个人预设走 `kickoff → verify`（团队预设走 `kickoff → pr → verify`）。
   - `medium`（中任务，2–5 天，或涉及权限/契约）：`kickoff → plan → pr → verify`。
   - `large`（大任务，涉及资金/库存/数据迁移/跨仓架构）：`kickoff → plan → pr → verify → preprod`。
3. **写代码的不自审**：独立评审必须新开会话（推荐换模型）执行。
4. **验证以证据为准**：每条 `AC-xx` 必须落真实命令/截图/人工确认证据，严禁 AI 替人工勾选 `manual` 类验收项。
5. **交接靠仓库，不靠聊天记录**：状态变化后立即更新 `progress.md` 的「交接头」。

## 2. 硬红线

- 严禁向保护分支（`main`、`master`、`release`、`preprod`）直接 `git push` 或本地 `git merge`。
- 严禁执行 `git push -f` / `--force` / `--force-with-lease`。
- 严禁未经负责人明确确认就合并 PR、删除远程分支、发布或操作生产数据。
- 严禁将密钥、Token、密码或真实客户敏感信息写入代码、日志、截图或文档。

## 3. 踩坑记录（活文档）

<!-- 每次复盘（retro）将高价值踩坑提炼为 1–2 行记在这里；同一问题踩两次优先转为自动化测试或脚本检查。 -->

- （示例）新增环境变量后，同步更新 `.env.example` 与 `.ai-kit/repos/default.md`。
