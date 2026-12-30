import type { OrcaWorkerApi } from 'orca/worker'
import type { ProgressSnapshot } from './protocol'
import { findConfigRoot, scanWorkspaceProgress } from './scanner'

const SELECTED_TASK_KEY = 'selectedTaskId'

async function resolveFocusedWorkspace(orca: OrcaWorkerApi): Promise<{
  workspacePath: string | null
  workspaceName: string
  gitBranch: string | null
}> {
  let ctx: {
    workspaceId?: string
    branch: string
    displayName: string
  } | null = null

  try {
    ctx = await orca.host.call('workspace.readContext')
  } catch {
    ctx = null
  }

  let workspaces: {
    id: string
    name: string
    path: string
    branch: string | null
  }[] = []

  try {
    const listed = await orca.host.call('workspace.list')
    workspaces = listed.workspaces || []
  } catch {
    workspaces = []
  }

  if (ctx) {
    const matched =
      (ctx.workspaceId && workspaces.find((w) => w.id === ctx?.workspaceId)) ||
      workspaces.find((w) => w.name === ctx?.displayName && w.branch === ctx?.branch) ||
      workspaces.find((w) => w.name === ctx?.displayName)
    if (matched) {
      return {
        workspacePath: matched.path,
        workspaceName: ctx.displayName || matched.name,
        gitBranch: ctx.branch || matched.branch || null
      }
    }
  }

  const withKit = workspaces.find((w) => w.path && findConfigRoot(w.path) !== null)
  if (withKit) {
    return {
      workspacePath: withKit.path,
      workspaceName: withKit.name,
      gitBranch: withKit.branch || null
    }
  }

  if (workspaces.length > 0) {
    return {
      workspacePath: workspaces[0].path,
      workspaceName: workspaces[0].name,
      gitBranch: workspaces[0].branch || null
    }
  }

  return {
    workspacePath: null,
    workspaceName: ctx?.displayName || 'Workspace',
    gitBranch: ctx?.branch || null
  }
}

async function computeSnapshot(
  orca: OrcaWorkerApi,
  explicitTaskId?: string | null
): Promise<ProgressSnapshot> {
  const stored = await orca.storage.get(SELECTED_TASK_KEY)
  const preferredTaskId =
    explicitTaskId !== undefined
      ? explicitTaskId
      : typeof stored === 'string' && stored
        ? stored
        : null

  const ws = await resolveFocusedWorkspace(orca)
  return scanWorkspaceProgress({
    workspacePath: ws.workspacePath,
    workspaceName: ws.workspaceName,
    gitBranch: ws.gitBranch,
    preferredTaskId
  })
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('progress.refresh', async (input) => {
    const snap = await computeSnapshot(orca, input?.selectedTaskId)
    orca.panels.post('progress.updated', snap)
    return snap
  })

  orca.panels.handle('progress.selectTask', async ({ taskId }) => {
    await orca.storage.set(SELECTED_TASK_KEY, taskId)
    const snap = await computeSnapshot(orca, taskId)
    orca.panels.post('progress.updated', snap)
    return snap
  })

  orca.events.on('workspace.changed', async () => {
    const snap = await computeSnapshot(orca)
    orca.panels.post('progress.updated', snap)
  })
}
