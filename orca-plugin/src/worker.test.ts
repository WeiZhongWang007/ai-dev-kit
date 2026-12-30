import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { scanWorkspaceProgress } from './scanner'

test('scanner reads .ai-kit tasks, gates, ACs, and blockers cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-dev-kit-orca-scan-'))
  try {
    const taskDir = path.join(tmpDir, '.ai-kit', 'tasks', 'demo-auth')
    fs.mkdirSync(taskDir, { recursive: true })
    fs.writeFileSync(
      path.join(tmpDir, '.ai-kit', 'kit.config.json'),
      JSON.stringify({ preset: 'solo', docsDir: '.ai-kit' }, null, 2),
      'utf8'
    )
    fs.writeFileSync(
      path.join(taskDir, 'goal.md'),
      `# Goal: OAuth Login (demo-auth)

- Task ID: \`demo-auth\`
- Owner: \`Alice\`
- Tier: \`small\`
- Branch: \`feat/demo-auth\`

## 2. Sanity Check (3 Questions)

- Conclusion: \`pass\`

## 4. Acceptance Criteria (AC)

| ID | Criterion (Precondition -> Action -> Observable Result) | Verify Mode |
|-|-|-|
| AC-01 | Valid login sets cookie | auto |
| AC-02 | Error banner renders on cancel | manual |
`,
      'utf8'
    )
    fs.writeFileSync(
      path.join(taskDir, 'progress.md'),
      `# Progress: OAuth Login (demo-auth)

## Handoff Header

- Current Step: verify
- Blockers: None
- Next Step: Finish AC-02

## Gate Log

| Date | Gate | Result | Reason | Approver | Evidence |
|-|-|-|-|-|-|
| 2026-12-30 | kickoff | pass | Clear | Alice | goal.md |

## Development & Self-Test

- Self-Test Command & Result: \`npm test -> passed\`

## Verification (AC Results)

| AC ID | Result | Verified By | Evidence |
|-|-|-|-|
| AC-01 | pass | AI | unit test |
| AC-02 | pending | <TODO> | <TODO> |
`,
      'utf8'
    )

    const snap = scanWorkspaceProgress({
      workspacePath: tmpDir,
      workspaceName: 'demo-repo',
      gitBranch: 'feat/demo-auth',
      preferredTaskId: null
    })

    assert.equal(snap.status, 'ready')
    assert.equal(snap.branchMatchedTaskId, 'demo-auth')
    assert.equal(snap.selectedTaskId, 'demo-auth')
    assert.equal(snap.tasks.length, 1)
    assert.equal(snap.tasks[0].inferredStep, 'verify')
    assert.equal(snap.tasks[0].acTotal, 2)
    assert.equal(snap.tasks[0].acPass, 1)
    assert.equal(snap.tasks[0].acPending, 1)
    assert.equal(snap.tasks[0].blockers.length, 1)
    // Verify strict JSON serializability (no undefined properties)
    assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('worker answers progress.refresh and persists task selection in storage', async () => {
  const host = mockHost({ storage: {} })
  const worker = await mountWorker(main, { host })

  const snap = await worker.request('progress.refresh', {})
  assert.equal(snap.status, 'no-workspace')
  assert.equal(snap.errorMessage, null)
  assert.ok(worker.posts.length >= 1)
  assert.equal(worker.posts[worker.posts.length - 1].event, 'progress.updated')

  const afterSelect = await worker.request('progress.selectTask', { taskId: 'demo-auth' })
  assert.equal(afterSelect.status, 'no-workspace')
  assert.deepEqual(host.data().storage, { selectedTaskId: 'demo-auth' })
  assert.deepEqual(worker.refusals, [])

  await worker.deactivate()
})
