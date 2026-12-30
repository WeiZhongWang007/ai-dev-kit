import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { ProgressSnapshot } from './protocol'

const SAMPLE_SNAPSHOT: ProgressSnapshot = {
  status: 'ready',
  workspaceName: 'my-app',
  workspacePath: '/tmp/my-app',
  gitBranch: 'feat/auth-login',
  preset: 'solo',
  selectedTaskId: 'auth-login',
  branchMatchedTaskId: 'auth-login',
  tasks: [
    {
      id: 'auth-login',
      title: 'Add OAuth login',
      tier: 'medium',
      owner: 'Alice',
      branch: 'feat/auth-login',
      inferredStep: 'verify',
      requiredGates: [
        { gate: 'kickoff', status: 'pass' },
        { gate: 'plan', status: 'pass' },
        { gate: 'pr', status: 'pass' },
        { gate: 'verify', status: 'pending' }
      ],
      acTotal: 2,
      acPass: 1,
      acFail: 0,
      acPending: 1,
      acs: [
        {
          id: 'AC-01',
          criterion: 'OAuth callback sets session cookie',
          verifyMode: 'auto',
          result: 'pass',
          verifiedBy: 'AI'
        },
        {
          id: 'AC-02',
          criterion: 'Declined consent renders error banner',
          verifyMode: 'manual',
          result: 'pending',
          verifiedBy: ''
        }
      ],
      repoStatuses: [
        {
          name: 'my-app',
          relPath: '.',
          exists: true,
          isGitRepo: true,
          branch: 'feat/auth-login',
          commit: '1234567',
          dirtyCount: 0
        }
      ],
      blockers: ['1 AC(s) still pending verification.'],
      nextStep: 'Verify AC-02',
      nextPrompt: 'Use the verify skill on "auth-login" to verify every AC.'
    }
  ],
  updatedAt: 1700000000000,
  errorMessage: null
}

test('panel renders task gates, AC progress, blockers, and handles refresh', async () => {
  let refreshCount = 0
  const host = mockHost({
    requests: {
      'progress.refresh': () => {
        refreshCount++
        return SAMPLE_SNAPSHOT
      },
      'progress.selectTask': () => SAMPLE_SNAPSHOT
    }
  })

  const view = await mount(panel, { host })
  assert.equal(refreshCount, 1)
  assert.ok(view.find({ text: /Add OAuth login/ }))
  assert.ok(view.find({ text: /1\/2 pass/ }))
  assert.ok(view.find({ text: /1 AC\(s\) still pending verification/ }))

  await view.press({ label: 'Refresh' })
  assert.equal(refreshCount, 2)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
