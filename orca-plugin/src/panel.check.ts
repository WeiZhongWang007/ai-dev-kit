import { defineCheck } from 'orca/testing'

export default defineCheck({
  noWorkspace: {},
  emptyWorkspace: {
    requests: {
      'progress.refresh': () => ({
        status: 'uninitialized',
        workspaceName: 'demo-repo',
        workspacePath: '/tmp/demo-repo',
        gitBranch: 'main',
        preset: 'solo',
        selectedTaskId: null,
        branchMatchedTaskId: null,
        tasks: [],
        updatedAt: 1700000000000,
        errorMessage: null
      })
    }
  },
  activeTask: {
    requests: {
      'progress.refresh': () => ({
        status: 'ready',
        workspaceName: 'demo-repo',
        workspacePath: '/tmp/demo-repo',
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
                verifiedBy: 'AI (npm test)'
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
                name: 'demo-repo',
                relPath: '.',
                exists: true,
                isGitRepo: true,
                branch: 'feat/auth-login',
                commit: 'a1b2c3d',
                dirtyCount: 0
              }
            ],
            blockers: ['1 AC(s) still pending verification.'],
            nextStep: 'Verify AC-02 manually and record Gate verify',
            nextPrompt: 'Use the verify skill on "auth-login" to verify every AC and attach evidence in progress.md.'
          }
        ],
        updatedAt: 1700000000000,
        errorMessage: null
      })
    }
  }
})
