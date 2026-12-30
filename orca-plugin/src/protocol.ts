// Shared panel <-> worker contract for ai-dev-kit Orca progress panel.
// All fields are strict JSON values (never undefined).

export type GateStatusItem = {
  gate: string
  status: 'pass' | 'reject' | 'pending'
}

export type AcItem = {
  id: string
  criterion: string
  verifyMode: string
  result: 'pass' | 'fail' | 'pending'
  verifiedBy: string
}

export type RepoStatusItem = {
  name: string
  relPath: string
  exists: boolean
  isGitRepo: boolean
  branch: string | null
  commit: string | null
  dirtyCount: number
}

export type TaskSummary = {
  id: string
  title: string
  tier: string
  owner: string
  branch: string
  inferredStep: string
  requiredGates: GateStatusItem[]
  acTotal: number
  acPass: number
  acFail: number
  acPending: number
  acs: AcItem[]
  repoStatuses: RepoStatusItem[]
  blockers: string[]
  nextStep: string
  nextPrompt: string
}

export type ProgressSnapshot = {
  status: 'ready' | 'uninitialized' | 'no-workspace' | 'error'
  workspaceName: string
  workspacePath: string | null
  gitBranch: string | null
  preset: string
  selectedTaskId: string | null
  branchMatchedTaskId: string | null
  tasks: TaskSummary[]
  updatedAt: number
  errorMessage: string | null
}

declare module 'orca' {
  interface PluginRequests {
    'progress.refresh': {
      input?: { selectedTaskId?: string | null }
      output: ProgressSnapshot
    }
    'progress.selectTask': {
      input: { taskId: string }
      output: ProgressSnapshot
    }
  }
  interface PluginPanelEvents {
    'progress.updated': ProgressSnapshot
  }
}
