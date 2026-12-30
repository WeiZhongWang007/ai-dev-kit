import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const CLI = path.join(ROOT, 'bin', 'ai-dev-kit.mjs');

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

test('full workflow lifecycle: init -> new -> check -> card -> status -> verify -> doctor', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-dev-kit-e2e-'));

  try {
    // 1. init
    const initRes = runCli(['init', '--preset', 'solo', '--dir', tmpDir], tmpDir);
    assert.equal(initRes.status, 0, initRes.stderr);
    assert.ok(fs.existsSync(path.join(tmpDir, '.ai-kit', 'kit.config.json')));
    assert.ok(fs.existsSync(path.join(tmpDir, '.ai-kit', 'repos', 'default.md')));
    assert.ok(fs.existsSync(path.join(tmpDir, 'AGENTS.md')));

    // 2. new medium task (should scaffold goal.md, plan.md, progress.md)
    const newRes = runCli(
      ['new', 'auth-oauth', '--title', 'Add OAuth login', '--tier', 'medium', '--owner', 'Alice'],
      tmpDir
    );
    assert.equal(newRes.status, 0, newRes.stderr);
    const taskDir = path.join(tmpDir, '.ai-kit', 'tasks', 'auth-oauth');
    assert.ok(fs.existsSync(path.join(taskDir, 'goal.md')));
    assert.ok(fs.existsSync(path.join(taskDir, 'plan.md')));
    assert.ok(fs.existsSync(path.join(taskDir, 'progress.md')));

    // 3. check should fail initially due to <TODO> placeholders
    const failKickoff = runCli(['check', 'auth-oauth', '--stage', 'kickoff', '--json'], tmpDir);
    assert.equal(failKickoff.status, 1);
    const failJson = JSON.parse(failKickoff.stdout);
    assert.equal(failJson.ok, false);
    assert.ok(failJson.errors.length > 0);

    // 4. fill out goal.md cleanly and verify kickoff check passes
    fs.writeFileSync(
      path.join(taskDir, 'goal.md'),
      `# Goal: Add OAuth login (auth-oauth)

- Task ID: \`auth-oauth\`
- Owner: \`Alice\`
- Tier: \`medium\`
- Tier Reason: \`Adds auth flow and session contract\`
- Estimate: \`2d\`
- Branch: \`feat/auth-oauth\`
- Repos: \`demo-app\`
- Reviewers: \`Fresh AI session\`
- Created: \`2026-12-30\`

## 1. Problem & Target Users

Users need one-click GitHub OAuth sign-in without maintaining a separate password.

## 2. Sanity Check (3 Questions)

1. **Is this a real, validated problem?** Yes, top requested onboarding improvement.
2. **Can we extend an existing flow instead of building from scratch?** Yes, reuses existing session middleware.
3. **Is the end-to-end user scenario closed (no dangling half-features)?** Yes, covers login, callback, and error state.

- Conclusion: \`pass\`

## 3. Scope & Non-Goals

- **In Scope**:
  - GitHub OAuth redirect and callback
- **Out of Scope (Non-Goals)**:
  - Enterprise SAML SSO

## 4. Acceptance Criteria (AC)

| ID | Criterion (Precondition -> Action -> Observable Result) | Verify Mode |
|-|-|-|
| AC-01 | Given valid OAuth code, when callback runs, then user session cookie is set | auto |
| AC-02 | Given declined OAuth consent, when redirected back, then friendly error banner renders | manual |

## 5. Success Metric

- Sign-in completion rate > 90% in test runs.
`,
      'utf8'
    );

    const passKickoff = runCli(['check', 'auth-oauth', '--stage', 'kickoff'], tmpDir);
    assert.equal(passKickoff.status, 0, passKickoff.stdout + passKickoff.stderr);

    // 5. fill out plan.md cleanly and check plan stage
    fs.writeFileSync(
      path.join(taskDir, 'plan.md'),
      `# Technical Plan: Add OAuth login (auth-oauth)

- Task ID: \`auth-oauth\`
- Based on Goal: \`goal.md\`
- Plan Summary: \`Add /auth/github and /auth/github/callback routes reusing existing session issuer.\`

## 1. Architecture & Data Flow

Browser redirects to GitHub OAuth, callback exchanges code for profile and issues signed session cookie.

## 2. Reuse & Impacted Files / Repos

| Repo / Module | Change Summary | Reuse Check |
|-|-|-|
| \`src/auth/oauth.ts\` | New OAuth handler | Reuses \`src/auth/session.ts\` |

## 3. Shared Contracts & Edge Cases

- API / Schema / CLI Contract: \`GET /auth/github\`, \`GET /auth/github/callback\`
- Boundary & Failure Handling:
  - Empty / invalid input: Reject missing state with 400
  - Concurrency / idempotency: State nonce single-use
  - Error recovery / fallback: Redirect to /login?error=oauth_denied

## 4. Test Matrix (Mapped to AC)

| AC ID | Test Type | Test Location / Command | Expected Result |
|-|-|-|-|
| AC-01 | unit | \`npm test -- oauth.test.ts\` | Session cookie issued |
| AC-02 | manual | Local dev browser check | Error banner visible |

## 5. Risks & Rollback

- Main Risks: Misconfigured callback URL
- Rollback Plan: Disable OAUTH_ENABLED flag and revert PR
`,
      'utf8'
    );

    const passPlan = runCli(['check', 'auth-oauth', '--stage', 'plan'], tmpDir);
    assert.equal(passPlan.status, 0, passPlan.stdout + passPlan.stderr);

    // 6. Test gate ordering violation detection
    fs.writeFileSync(
      path.join(taskDir, 'progress.md'),
      `# Progress: Add OAuth login (auth-oauth)

## Handoff Header

- Current Owner: Alice (Updated: 2026-12-30)
- Current Step: verify
- Branch Status: \`feat/auth-oauth\`
- Doing: Verifying ACs
- Blockers: None
- Next Step: Gate verify approval
- Forbidden: Do not push to main

## Gate Log

| Date | Gate | Result | Reason | Approver | Evidence |
|-|-|-|-|-|-|
| 2026-12-30 | kickoff | pass | Goal clear | Alice | goal.md |
| 2026-12-30 | verify | pass | Premature pass | Alice | test |

## Development & Self-Test

- Self-Test Command & Result: \`npm test -> 12 passed\`
- Changed Files Summary: \`src/auth/oauth.ts\`

## Change Log

| Date | Type | Summary | Re-approve Plan? | Approved By |
|-|-|-|-|-|

## Independent Review

- Reviewer / Session: \`Fresh session (Reviewer Model)\`
- PR Link: \`https://github.com/example/demo/pull/1\`
- Findings & Resolution: \`0 blocking, 1 nit resolved\`

## Verification (AC Results)

| AC ID | Result | Verified By | Evidence |
|-|-|-|-|
| AC-01 | pass | AI (npm test) | oauth.test.ts passed |
| AC-02 | pass | Alice | Verified error banner locally |

## Release & Retro

- Release Date / Commit: \`<TODO>\`
- Actual Effort: \`<TODO>\`
- What Went Well: \`<TODO>\`
- Lessons to Promote to AGENTS.md: \`<TODO>\`
`,
      'utf8'
    );

    const orderFail = runCli(['check', 'auth-oauth', '--stage', 'verify', '--json'], tmpDir);
    assert.equal(orderFail.status, 1);
    const orderJson = JSON.parse(orderFail.stdout);
    assert.ok(orderJson.errors.some((e) => /Gate order violation/i.test(e)));

    // 7. Fix gate log with proper sequence (kickoff -> plan -> pr) and re-verify
    const fixedProgress = fs
      .readFileSync(path.join(taskDir, 'progress.md'), 'utf8')
      .replace(
        '| 2026-12-30 | verify | pass | Premature pass | Alice | test |',
        '| 2026-12-30 | plan | pass | Reuse verified | Alice | plan.md |\n| 2026-12-30 | pr | pass | Fresh session review clean | Alice | PR #1 |'
      );
    fs.writeFileSync(path.join(taskDir, 'progress.md'), fixedProgress, 'utf8');

    const passVerify = runCli(['check', 'auth-oauth', '--stage', 'verify'], tmpDir);
    assert.equal(passVerify.status, 0, passVerify.stdout + passVerify.stderr);

    // 8. status --json & --all
    const statusRes = runCli(['status', 'auth-oauth', '--json'], tmpDir);
    assert.equal(statusRes.status, 0, statusRes.stderr);
    const statusJson = JSON.parse(statusRes.stdout);
    assert.equal(statusJson.inferredStep, 'verify');
    assert.equal(statusJson.acSummary.pass, 2);
    assert.equal(statusJson.acSummary.pending, 0);
    assert.equal(statusJson.blockers.length, 0);

    const listRes = runCli(['status', '--all', '--json'], tmpDir);
    assert.equal(listRes.status, 0, listRes.stderr);
    const listJson = JSON.parse(listRes.stdout);
    assert.equal(listJson.length, 1);
    assert.equal(listJson[0].id, 'auth-oauth');

    // 9. card --gate verify produces 5-point self-check with YES answers
    const cardRes = runCli(['card', 'auth-oauth', '--gate', 'verify'], tmpDir);
    assert.equal(cardRes.status, 0, cardRes.stderr);
    assert.match(cardRes.stdout, /5-Point Verification Self-Check/);
    assert.match(cardRes.stdout, /All ACs passed with 0 pending\?\*\* YES/);
    assert.match(cardRes.stdout, /Manual ACs verified by a human\?\*\* YES/);
    assert.match(cardRes.stdout, /Independent review recorded \(fresh session\)\?\*\* YES/);

    // 10. doctor
    const docRes = runCli(['doctor', '--json'], tmpDir);
    assert.equal(docRes.status, 0, docRes.stderr);
    const docJson = JSON.parse(docRes.stdout);
    assert.equal(docJson.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('gate command validates prerequisites, records pass/reject, and supports --lang zh templates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-dev-kit-zh-'));

  try {
    // 1. Initialize in Chinese
    const initRes = runCli(['init', '--preset', 'solo', '--lang', 'zh', '--dir', tmpDir], tmpDir);
    assert.equal(initRes.status, 0, initRes.stderr);
    const agents = fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf8');
    assert.match(agents, /项目协作规范/);

    // 2. Scaffold a Chinese medium task
    const newRes = runCli(
      ['new', 'zh-order', '--title', '订单导出优化', '--tier', 'medium', '--owner', '张三'],
      tmpDir
    );
    assert.equal(newRes.status, 0, newRes.stderr);
    const taskDir = path.join(tmpDir, '.ai-kit', 'tasks', 'zh-order');

    // 3. gate kickoff should fail while goal.md still has <TODO>
    const blockedGate = runCli(
      ['gate', 'zh-order', '--gate', 'kickoff', '--result', 'pass', '--approver', '张三'],
      tmpDir
    );
    assert.equal(blockedGate.status, 1);

    // 4. Fill Chinese goal.md and plan.md cleanly
    fs.writeFileSync(
      path.join(taskDir, 'goal.md'),
      `# 目标：订单导出优化（zh-order）

- 任务 ID：\`zh-order\`
- 负责人：\`张三\`
- 任务分级：\`medium\`
- 分级理由：\`涉及异步任务与大文件导出\`
- 预计耗时：\`2d\`
- 开发分支：\`feat/zh-order\`
- 涉及仓库：\`demo-app\`
- 评审人：\`新会话独立评审\`
- 创建日期：\`2026-12-30\`

## 1. 问题与目标用户

大商户导出超过 5 万行订单时同步请求超时。

## 2. 合理性三问

1. **这是真实且已验证的问题吗？** 是，线上每周出现超时报错。
2. **能否复用/扩展现有能力，而不是另起炉灶？** 是，复用现有异步队列。
3. **端到端用户闭环是否完整（没有半成品悬空）？** 是，包含触发、轮询与下载。

- 结论：\`pass\`

## 3. 范围与非目标

- **本次要做（In Scope）**：
  - 异步生成 CSV 并提供下载链接
- **本次不做（Non-Goals）**：
  - Excel 复杂样式导出

## 4. 验收标准（AC）

| ID | 验收标准（前置条件 -> 操作 -> 可观测结果） | 验证方式 |
|-|-|-|
| AC-01 | 5 万行订单导出在后台完成后可正常下载且行数一致 | auto |
| AC-02 | 导出中页面展示进度且不阻塞交互 | manual |

## 5. 成功指标

- 5 万行导出成功率 100%。
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(taskDir, 'plan.md'),
      `# 技术方案：订单导出优化（zh-order）

- 任务 ID：\`zh-order\`
- 对应目标：\`goal.md\`
- 方案摘要：\`改为异步导出任务，流式写入 CSV 并上传对象存储。\`

## 1. 架构与数据流

接口创建导出任务 -> Worker 流式查询并写 CSV -> 状态更新为 ready。

## 2. 复用检查与影响范围

| 仓库 / 模块 | 改动摘要 | 复用检查 |
|-|-|-|
| \`src/export/worker.ts\` | 新增流式导出 Worker | 复用现有队列模块 |

## 3. 共享契约与边界处理

- 接口 / Schema / CLI 契约：\`POST /exports\`, \`GET /exports/:id\`
- 边界与异常处理：
  - 空值 / 非法输入：空数据集生成仅含表头的 CSV
  - 并发 / 幂等：同一用户同时仅允许 1 个导出任务
  - 失败恢复 / 降级：失败后标记 failed 并提示重试

## 4. 测试矩阵（映射至 AC）

| AC 编号 | 测试类型 | 测试位置 / 命令 | 预期结果 |
|-|-|-|-|
| AC-01 | unit | \`npm test -- export.test.ts\` | 行数与内容一致 |
| AC-02 | manual | 本地联调验证 | 进度可见、无卡死 |

## 5. 风险与回滚方案

- 主要风险：内存溢出
- 回滚方案：关闭异步导出开关切回旧同步逻辑
`,
      'utf8'
    );

    // 5. Attempting Gate plan before Gate kickoff must fail
    const outOfOrder = runCli(
      ['gate', 'zh-order', '--gate', 'plan', '--result', 'pass', '--approver', '张三'],
      tmpDir
    );
    assert.equal(outOfOrder.status, 1);

    // 6. Record Gate kickoff pass -> automatically advances Handoff Header to plan
    const passKickoff = runCli(
      [
        'gate',
        'zh-order',
        '--gate',
        'kickoff',
        '--result',
        'pass',
        '--approver',
        '张三',
        '--reason',
        '目标与 AC 清晰',
      ],
      tmpDir
    );
    assert.equal(passKickoff.status, 0, passKickoff.stdout + passKickoff.stderr);

    const progressAfterKickoff = fs.readFileSync(path.join(taskDir, 'progress.md'), 'utf8');
    assert.match(progressAfterKickoff, /\|\s*\d{4}-\d{2}-\d{2}\s*\|\s*kickoff\s*\|\s*pass\s*\|\s*目标与 AC 清晰\s*\|\s*张三\s*\|/);
    assert.match(progressAfterKickoff, /- 当前步骤：plan/);

    // 7. Record Gate plan reject -> sets blocker, then record Gate plan pass -> advances to develop
    const rejectPlan = runCli(
      ['gate', 'zh-order', '--gate', 'plan', '--reject', '--approver', '张三', '--reason', '补充并发限流'],
      tmpDir
    );
    assert.equal(rejectPlan.status, 0, rejectPlan.stdout + rejectPlan.stderr);
    const afterReject = fs.readFileSync(path.join(taskDir, 'progress.md'), 'utf8');
    assert.match(afterReject, /Gate plan rejected: 补充并发限流/);

    const passPlan = runCli(
      ['gate', 'zh-order', '--gate', 'plan', '--pass', '--approver', '张三', '--reason', '并发限流已补充'],
      tmpDir
    );
    assert.equal(passPlan.status, 0, passPlan.stdout + passPlan.stderr);

    const statusJson = JSON.parse(runCli(['status', 'zh-order', '--json'], tmpDir).stdout);
    assert.equal(statusJson.inferredStep, 'develop');
    assert.equal(statusJson.acSummary.total, 2);

    const cardOut = runCli(['card', 'zh-order', '--gate', 'plan'], tmpDir).stdout;
    assert.match(cardOut, /ai-dev-kit gate zh-order --gate plan --result pass/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1: upgrade-tier, multi-repo git status aggregation, and standalone --html dashboard', () => {
  const rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-dev-kit-p1-'));
  const workspaceDir = path.join(rootTmp, 'workspace');
  const repoWeb = path.join(rootTmp, 'repo-web');
  const repoApi = path.join(rootTmp, 'repo-api');
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(repoWeb, { recursive: true });
  fs.mkdirSync(repoApi, { recursive: true });

  const git = (cwd, args) => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };

  try {
    // Prepare two real sibling git repos: repo-web (clean, feat/multi-demo) and repo-api (dirty, main)
    for (const [dir, branch] of [
      [repoWeb, 'feat/multi-demo'],
      [repoApi, 'main'],
    ]) {
      git(dir, ['init', '-b', branch]);
      git(dir, ['config', 'user.name', 'Tester']);
      git(dir, ['config', 'user.email', 'tester@example.com']);
      fs.writeFileSync(path.join(dir, 'README.md'), '# test\n', 'utf8');
      git(dir, ['add', '.']);
      git(dir, ['commit', '-m', 'init']);
    }
    fs.writeFileSync(path.join(repoApi, 'dirty.txt'), 'uncommitted change\n', 'utf8');

    // 1. Initialize workspace and configure repos map
    assert.equal(runCli(['init', '--preset', 'solo', '--dir', workspaceDir], workspaceDir).status, 0);
    const cfgPath = path.join(workspaceDir, '.ai-kit', 'kit.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    cfg.repos = { 'repo-web': '../repo-web', 'repo-api': '../repo-api' };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');

    // 2. Create small task (no plan.md initially)
    assert.equal(
      runCli(
        [
          'new',
          'multi-demo',
          '--title',
          'Cross-repo feature',
          '--tier',
          'small',
          '--owner',
          'Bob',
          '--repos',
          'repo-web, repo-api',
        ],
        workspaceDir
      ).status,
      0
    );
    const taskDir = path.join(workspaceDir, '.ai-kit', 'tasks', 'multi-demo');
    assert.equal(fs.existsSync(path.join(taskDir, 'plan.md')), false);

    // Fill goal.md & pass kickoff
    fs.writeFileSync(
      path.join(taskDir, 'goal.md'),
      `# Goal: Cross-repo feature (multi-demo)

- Task ID: \`multi-demo\`
- Owner: \`Bob\`
- Tier: \`small\`
- Tier Reason: \`Initially small UI tweak\`
- Estimate: \`1d\`
- Branch: \`feat/multi-demo\`
- Repos: \`repo-web, repo-api\`
- Reviewers: \`Fresh AI session\`
- Created: \`2026-12-30\`

## 1. Problem & Target Users

Need synchronized UI and API field update.

## 2. Sanity Check (3 Questions)

1. **Is this a real, validated problem?** Yes.
2. **Can we extend an existing flow instead of building from scratch?** Yes.
3. **Is the end-to-end user scenario closed (no dangling half-features)?** Yes.

- Conclusion: \`pass\`

## 3. Scope & Non-Goals

- **In Scope**:
  - Update payload field
- **Out of Scope (Non-Goals)**:
  - Legacy v1 endpoint

## 4. Acceptance Criteria (AC)

| ID | Criterion (Precondition -> Action -> Observable Result) | Verify Mode |
|-|-|-|
| AC-01 | API returns new field with 200 status | auto |
| AC-02 | Web renders new field cleanly | manual |

## 5. Success Metric

- Zero contract mismatch errors.
`,
      'utf8'
    );
    assert.equal(
      runCli(
        ['gate', 'multi-demo', '--gate', 'kickoff', '--pass', '--approver', 'Bob', '--reason', 'Goal approved'],
        workspaceDir
      ).status,
      0
    );

    // 3. Upgrade tier small -> medium
    const upRes = runCli(
      [
        'upgrade-tier',
        'multi-demo',
        '--to',
        'medium',
        '--reason',
        'Requires shared API schema change',
        '--approver',
        'Bob',
      ],
      workspaceDir
    );
    assert.equal(upRes.status, 0, upRes.stdout + upRes.stderr);

    // Reject same/lower tier upgrade
    assert.equal(runCli(['upgrade-tier', 'multi-demo', '--to', 'medium'], workspaceDir).status, 1);

    // Verify plan.md was scaffolded with AC-01 and AC-02, goal.md updated, and Change Log recorded
    assert.equal(fs.existsSync(path.join(taskDir, 'plan.md')), true);
    const planText = fs.readFileSync(path.join(taskDir, 'plan.md'), 'utf8');
    assert.match(planText, /\|\s*AC-01\s*\|/);
    assert.match(planText, /\|\s*AC-02\s*\|/);
    const goalAfter = fs.readFileSync(path.join(taskDir, 'goal.md'), 'utf8');
    assert.match(goalAfter, /- Tier: `medium`/);
    const progressAfter = fs.readFileSync(path.join(taskDir, 'progress.md'), 'utf8');
    assert.match(progressAfter, /Tier Upgrade/);
    assert.match(progressAfter, /- Current Step: plan/);

    // 4. Multi-repo status aggregation via --json
    const statusRes = runCli(['status', 'multi-demo', '--json'], workspaceDir);
    assert.equal(statusRes.status, 0, statusRes.stderr);
    const statusJson = JSON.parse(statusRes.stdout);
    assert.equal(statusJson.tier, 'medium');
    assert.equal(statusJson.inferredStep, 'plan');
    assert.equal(statusJson.repoStatuses.length, 2);

    const webRepo = statusJson.repoStatuses.find((r) => r.name === 'repo-web');
    const apiRepo = statusJson.repoStatuses.find((r) => r.name === 'repo-api');
    assert.equal(webRepo.branch, 'feat/multi-demo');
    assert.equal(webRepo.dirtyCount, 0);
    assert.equal(apiRepo.branch, 'main');
    assert.equal(apiRepo.dirtyCount, 1);

    // 5. Generate standalone HTML dashboard via --html
    const htmlRes = runCli(['status', '--html'], workspaceDir);
    assert.equal(htmlRes.status, 0, htmlRes.stderr);
    const dashPath = path.join(workspaceDir, '.ai-kit', 'dashboard.html');
    assert.equal(fs.existsSync(dashPath), true);

    const html = fs.readFileSync(dashPath, 'utf8');
    assert.match(html, /<!DOCTYPE html>/);
    assert.match(html, /multi-demo/);
    assert.match(html, /Cross-repo feature/);
    assert.match(html, /repo-api: main@/);
    assert.match(html, /1 dirty/);
    assert.doesNotMatch(html, /<script[^>]+src=["']https?:/i);
    assert.doesNotMatch(html, /<link[^>]+href=["']https?:/i);
  } finally {
    fs.rmSync(rootTmp, { recursive: true, force: true });
  }
});
