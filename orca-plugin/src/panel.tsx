import {
  atom,
  Badge,
  Callout,
  Card,
  Code,
  Collapsible,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  plugin,
  Progress,
  read,
  Row,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Text,
  type PanelContext,
  type Tone
} from 'orca'
import type { ProgressSnapshot, TaskSummary } from './protocol'

const snapshot = atom<ProgressSnapshot | null>(null)
const loading = atom<boolean>(false)
const requestError = atom<string | null>(null)

async function refresh(selectedTaskId?: string | null): Promise<void> {
  set(loading, true)
  set(requestError, null)
  try {
    const answer = await plugin.request(
      'progress.refresh',
      selectedTaskId !== undefined ? { selectedTaskId } : {}
    )
    set(snapshot, answer)
  } catch (err) {
    set(requestError, err instanceof Error ? err.message : String(err))
  } finally {
    set(loading, false)
  }
}

async function selectTask(taskId: string): Promise<void> {
  set(loading, true)
  set(requestError, null)
  try {
    const answer = await plugin.request('progress.selectTask', { taskId })
    set(snapshot, answer)
  } catch (err) {
    set(requestError, err instanceof Error ? err.message : String(err))
  } finally {
    set(loading, false)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('progress.updated', (next) => {
      set(snapshot, next)
      set(requestError, null)
    })
  )
  void refresh()
}

function tierTone(tier: string): Tone {
  if (tier === 'large') return 'warning'
  if (tier === 'medium') return 'accent'
  return 'neutral'
}

function stepTone(step: string, blockerCount: number): Tone {
  if (step === 'done') return 'success'
  if (blockerCount > 0) return 'warning'
  return 'accent'
}

function gateTone(status: 'pass' | 'reject' | 'pending'): Tone {
  if (status === 'pass') return 'success'
  if (status === 'reject') return 'danger'
  return 'neutral'
}

function gateSymbol(status: 'pass' | 'reject' | 'pending'): string {
  if (status === 'pass') return '✓'
  if (status === 'reject') return '✗'
  return '○'
}

function renderTask(task: TaskSummary) {
  const acPct = task.acTotal > 0 ? Math.round((task.acPass / task.acTotal) * 100) : 0
  return (
    <Stack gap="sm">
      <Card title={task.title} description={`${task.id} · Owner: ${task.owner}`}>
        <Stack gap="sm">
          <Row gap="xs" wrap>
            <Badge tone={tierTone(task.tier)}>{task.tier}</Badge>
            <Badge tone={stepTone(task.inferredStep, task.blockers.length)}>
              {task.inferredStep}
            </Badge>
            {task.branch ? <Badge tone="neutral">{task.branch}</Badge> : null}
          </Row>

          <Row gap="xs" wrap>
            {task.requiredGates.map((g) => (
              <Badge key={g.gate} tone={gateTone(g.status)}>
                {`${gateSymbol(g.status)} ${g.gate}`}
              </Badge>
            ))}
          </Row>

          <Stack gap="xs">
            <Row justify="between">
              <Text size="xs" muted>
                Acceptance Criteria
              </Text>
              <Text size="xs" weight="medium">
                {`${task.acPass}/${task.acTotal} pass${task.acFail > 0 ? ` · ${task.acFail} fail` : ''}${task.acPending > 0 ? ` · ${task.acPending} pending` : ''}`}
              </Text>
            </Row>
            <Progress label="AC completion" labelHidden value={acPct} />
          </Stack>
        </Stack>
      </Card>

      {task.blockers.length > 0 ? (
        <Callout tone="warning" title={`Blockers (${task.blockers.length})`} icon="warning">
          <Stack gap="xs">
            {task.blockers.map((b, idx) => (
              <Text key={idx} size="xs">
                {`• ${b}`}
              </Text>
            ))}
          </Stack>
        </Callout>
      ) : (
        <Callout tone="success" title="No blockers for current step" icon="check">
          <Text size="xs" muted>
            {task.nextStep || 'Ready to proceed to the next gate.'}
          </Text>
        </Callout>
      )}

      {task.repoStatuses.length > 0 ? (
        <Collapsible title={`Repos (${task.repoStatuses.length})`} defaultOpen={task.repoStatuses.length <= 3}>
          <List label="Repository Git status">
            {task.repoStatuses.map((r) => (
              <ListItem
                key={r.name}
                title={r.name}
                description={
                  !r.exists
                    ? `Path missing (${r.relPath})`
                    : !r.isGitRepo
                      ? `Not a Git repo (${r.relPath})`
                      : `${r.branch}@${r.commit} · ${r.dirtyCount > 0 ? `${r.dirtyCount} uncommitted` : 'clean'}`
                }
                icon="branch"
              />
            ))}
          </List>
        </Collapsible>
      ) : null}

      {task.acs.length > 0 ? (
        <Collapsible title={`AC Checklist (${task.acPass}/${task.acTotal})`}>
          <List label="Acceptance Criteria">
            {task.acs.map((ac) => (
              <ListItem
                key={ac.id}
                title={`${ac.id} [${ac.result}] (${ac.verifyMode || 'auto'})`}
                description={ac.criterion}
                icon={ac.result === 'pass' ? 'check' : ac.result === 'fail' ? 'error' : 'flag'}
              />
            ))}
          </List>
        </Collapsible>
      ) : null}

      <Card title="Suggested Next Prompt">
        <Code block>{task.nextPrompt}</Code>
      </Card>
    </Stack>
  )
}

export default function Panel() {
  const data = read(snapshot)
  const isBusy = read(loading)
  const err = read(requestError)

  const selectedTask =
    data && data.selectedTaskId
      ? data.tasks.find((t) => t.id === data.selectedTaskId) || data.tasks[0] || null
      : null

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Row gap="xs" align="center">
          <Heading level={2}>AI Dev Kit</Heading>
          {selectedTask ? (
            <Badge tone={stepTone(selectedTask.inferredStep, selectedTask.blockers.length)}>
              {selectedTask.inferredStep}
            </Badge>
          ) : null}
        </Row>
        <IconButton
          icon="refresh"
          label="Refresh"
          variant="ghost"
          size="sm"
          disabled={isBusy}
          onPress={() => refresh(data?.selectedTaskId ?? null)}
        />
      </Row>

      {err ? (
        <Callout tone="danger" title="Refresh Error" icon="error">
          <Text size="xs">{err}</Text>
        </Callout>
      ) : null}

      {!data ? (
        <Row gap="xs" align="center">
          <Spinner label="Loading progress" />
          <Text size="xs" muted>
            Scanning workspace...
          </Text>
        </Row>
      ) : data.status === 'no-workspace' ? (
        <EmptyState
          title="No workspace focused"
          description="Open a project folder in Orca to track ai-dev-kit tasks."
          icon="folder"
        />
      ) : data.status === 'uninitialized' ? (
        <EmptyState
          title="ai-dev-kit not initialized"
          description={`No .ai-kit/kit.config.json found in ${data.workspaceName}. Run "ai-dev-kit init" in this repo.`}
          icon="blocks"
        />
      ) : data.status === 'error' ? (
        <Callout tone="danger" title="Scan Error" icon="error">
          <Text size="xs">{data.errorMessage || 'Unknown error reading .ai-kit/'}</Text>
        </Callout>
      ) : (
        <Stack gap="sm">
          <Row justify="between" align="center" wrap>
            <Text size="xs" muted>
              {`${data.workspaceName}${data.gitBranch ? ` (${data.gitBranch})` : ''} · ${data.preset}`}
            </Text>
            <Text size="xs" muted>
              {`${data.tasks.length} task(s)`}
            </Text>
          </Row>

          {data.tasks.length === 0 ? (
            <EmptyState
              title="No tasks yet"
              description='Run `ai-dev-kit new <id> --title "..."` to create your first task.'
              icon="flag"
            />
          ) : (
            <Stack gap="sm">
              <Select
                label="Active Task"
                value={selectedTask?.id || ''}
                options={data.tasks.map((t) => ({
                  value: t.id,
                  label: `${t.id} — ${t.title}${data.branchMatchedTaskId === t.id ? ' (branch)' : ''}`
                }))}
                onChange={(val) => {
                  void selectTask(val)
                }}
              />
              <Separator />
              {selectedTask ? renderTask(selectedTask) : null}
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  )
}
