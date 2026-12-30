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
