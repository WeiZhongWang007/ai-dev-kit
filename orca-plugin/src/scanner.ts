// Self-contained .ai-kit/ workspace scanner for the Orca worker.
// Supports both English and Chinese ai-dev-kit templates with zero external dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import type {
  AcItem,
  GateStatusItem,
  ProgressSnapshot,
  RepoStatusItem,
  TaskSummary
} from './protocol'

type KitConfig = {
  preset: string
  docsDir: string
  repos: Record<string, string>
  tiers: Record<string, { gates: string[] }>
}

const DEFAULT_TIERS: Record<string, Record<string, { gates: string[] }>> = {
  solo: {
    small: { gates: ['kickoff', 'verify'] },
    medium: { gates: ['kickoff', 'plan', 'pr', 'verify'] },
    large: { gates: ['kickoff', 'plan', 'pr', 'verify', 'preprod'] }
  },
  team: {
    small: { gates: ['kickoff', 'pr', 'verify'] },
    medium: { gates: ['kickoff', 'plan', 'pr', 'verify'] },
    large: { gates: ['kickoff', 'plan', 'pr', 'verify', 'preprod'] }
  }
}

const KNOWN_GATES = ['kickoff', 'plan', 'pr', 'verify', 'preprod']

function stripComments(md: string): string {
  return String(md || '').replace(/<!--[\s\S]*?-->/g, '')
}

function stripInlineCode(value: string): string {
  const s = String(value || '').trim()
  return s.startsWith('`') && s.endsWith('`') && s.length >= 2 ? s.slice(1, -1).trim() : s
}

function isPlaceholder(value: string): boolean {
  const s = stripInlineCode(value)
  if (!s) return true
  if (/<TODO\b[^>]*>/i.test(s)) return true
  if (/^<.*>$/.test(s)) return true
  return /^(TBD|TODO|\?+)$/i.test(s)
}

function parseBulletFields(md: string): Map<string, string> {
  const cleaned = stripComments(md)
  const map = new Map<string, string>()
  for (const line of cleaned.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+([^:：]+?)\s*[:：]\s*(.*)$/)
    if (!m) continue
    const key = m[1].replace(/\*\*/g, '').trim().toLowerCase()
    if (!map.has(key)) map.set(key, stripInlineCode(m[2]))
  }
  return map
}

function getFieldAny(map: Map<string, string>, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const val = map.get(key.toLowerCase())
    if (val !== undefined) return val
  }
  return fallback
}

function extractSection(md: string, headingRegex: RegExp): string {
  const lines = stripComments(md).split(/\r?\n/)
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]) && headingRegex.test(lines[i].trim())) {
      start = i + 1
      break
    }
  }
  if (start === -1) return ''
  const out: string[] = []
  for (let i = start; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break
    out.push(lines[i])
  }
  return out.join('\n').trim()
}

function splitRow(line: string): string[] {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|')) t = t.slice(0, -1)
  return t.split('|').map((c) => c.trim())
}

function isSepRow(line: string): boolean {
  if (!line.startsWith('|')) return false
  const cells = splitRow(line)
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c))
}

function parseTable(section: string): Record<string, string>[] {
  const lines = stripComments(section)
    .split(/\r?\n/)
    .map((l) => l.trim())
  let headerIdx = -1
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].startsWith('|') && isSepRow(lines[i + 1])) {
      headerIdx = i
      break
    }
  }
  if (headerIdx === -1) return []
  const headers = splitRow(lines[headerIdx])
  const rows: Record<string, string>[] = []
  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i]
    if (!line.startsWith('|')) break
    if (isSepRow(line)) continue
    const cells = splitRow(line)
    if (cells.every((c) => c === '')) continue
    const row: Record<string, string> = {}
    for (let c = 0; c < headers.length; c++) {
      const val = stripInlineCode(cells[c] ?? '')
      row[headers[c]] = val
      row[headers[c].toLowerCase()] = val
    }
    rows.push(row)
  }
  return rows
}

function gitCmd(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
  } catch {
    return null
  }
}

function readRepoStatus(projectRoot: string, name: string, targetPath: string): RepoStatusItem {
  const resolved = path.resolve(targetPath)
  const relPath = path.relative(projectRoot, resolved) || '.'
  if (!fs.existsSync(resolved)) {
    return { name, relPath, exists: false, isGitRepo: false, branch: null, commit: null, dirtyCount: 0 }
  }
  const branch = gitCmd(resolved, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const commit = gitCmd(resolved, ['rev-parse', '--short', 'HEAD'])
  if (!branch) {
    return { name, relPath, exists: true, isGitRepo: false, branch: null, commit: null, dirtyCount: 0 }
  }
  const porcelain = gitCmd(resolved, ['status', '--porcelain']) || ''
  const dirtyCount = porcelain ? porcelain.split(/\r?\n/).filter(Boolean).length : 0
  return { name, relPath, exists: true, isGitRepo: true, branch, commit, dirtyCount }
}

function resolveRepos(projectRoot: string, cfg: KitConfig, reposField: string): RepoStatusItem[] {
  const rawNames = String(reposField || '')
    .split(/[,，、\s]+/)
    .map((s) => s.trim().replace(/^`|`$/g, ''))
    .filter((s) => s && !/^<.*>$/.test(s) && !/^(none|n\/a|无)$/i.test(s))

  const names: string[] = []
  for (const n of rawNames) {
    if (!names.includes(n)) names.push(n)
  }
  if (names.length === 0) {
    for (const k of Object.keys(cfg.repos)) {
      if (!names.includes(k)) names.push(k)
    }
  }

  return names.map((name) => {
    let targetPath: string
    if (cfg.repos[name]) {
      targetPath = path.resolve(projectRoot, cfg.repos[name])
    } else if (name === path.basename(projectRoot) || name === '.' || name === 'default') {
      targetPath = projectRoot
    } else {
      const child = path.resolve(projectRoot, name)
      const sibling = path.resolve(projectRoot, '..', name)
      targetPath = fs.existsSync(child) ? child : sibling
    }
    return readRepoStatus(projectRoot, name, targetPath)
  })
}

export function findConfigRoot(startDir: string): { projectRoot: string; configPath: string } | null {
  let current = path.resolve(startDir)
  while (true) {
    for (const candidate of [
      path.join(current, '.ai-kit', 'kit.config.json'),
      path.join(current, 'kit.config.json')
    ]) {
      if (fs.existsSync(candidate)) {
        return { projectRoot: current, configPath: candidate }
      }
    }
    const parent = path.dirname(current)
    if (parent === current) return null
    current = parent
  }
}

function loadKitConfig(configPath: string): KitConfig {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<KitConfig>
  const preset = raw.preset === 'team' ? 'team' : 'solo'
  return {
    preset,
    docsDir: typeof raw.docsDir === 'string' && raw.docsDir ? raw.docsDir : '.ai-kit',
    repos: raw.repos && typeof raw.repos === 'object' ? raw.repos : {},
    tiers: raw.tiers && typeof raw.tiers === 'object' ? raw.tiers : DEFAULT_TIERS[preset]
  }
}

function scanTask(taskDir: string, projectRoot: string, cfg: KitConfig): TaskSummary {
  const goalPath = path.join(taskDir, 'goal.md')
  const planPath = path.join(taskDir, 'plan.md')
  const progressPath = path.join(taskDir, 'progress.md')

  const goalText = fs.existsSync(goalPath) ? fs.readFileSync(goalPath, 'utf8') : ''
  const planText = fs.existsSync(planPath) ? fs.readFileSync(planPath, 'utf8') : ''
  const progressText = fs.existsSync(progressPath) ? fs.readFileSync(progressPath, 'utf8') : ''

  const goalFields = parseBulletFields(goalText)
  const sanityFields = parseBulletFields(
    extractSection(goalText, /^##\s+2\.\s*(?:Sanity Check|合理性三问)/i)
  )
  const handoffFields = parseBulletFields(
    extractSection(progressText, /^##\s+(?:Handoff Header|交接头)/i)
  )
  const devFields = parseBulletFields(
    extractSection(progressText, /^##\s+(?:Development & Self-Test|开发与自测)/i)
  )
  const reviewFields = parseBulletFields(
    extractSection(progressText, /^##\s+(?:Independent Review|独立评审)/i)
  )
  const retroFields = parseBulletFields(
    extractSection(progressText, /^##\s+(?:Release & Retro|发布与复盘)/i)
  )

  const id = getFieldAny(goalFields, ['Task ID', '任务 ID']) || path.basename(taskDir)
  const headingMatch = stripComments(goalText || progressText).match(/^#\s+(.+)$/m)
  const title = (headingMatch ? headingMatch[1].trim() : id)
    .replace(/^(?:Goal|Progress|Technical Plan|目标|进度|技术方案)[:：]\s*/i, '')
    .trim()

  const tier = (getFieldAny(goalFields, ['Tier', '任务分级'], 'small') || 'small').toLowerCase()
  const owner = getFieldAny(goalFields, ['Owner', '负责人'], 'owner')
  const branch = getFieldAny(goalFields, ['Branch', '开发分支'], '')
  const reposField = getFieldAny(goalFields, ['Repos', '涉及仓库'], '')

  const reqGateNames =
    cfg.tiers[tier]?.gates || DEFAULT_TIERS[cfg.preset]?.[tier]?.gates || ['kickoff', 'verify']

  const gateRows = parseTable(extractSection(progressText, /^##\s+(?:Gate Log|关口记录)/i))
  const latestGate = new Map<string, 'pass' | 'reject'>()
  for (const row of gateRows) {
    const g = (row['gate'] || row['关口'] || '').toLowerCase()
    const r = (row['result'] || row['结果'] || row['结论'] || '').toLowerCase()
    if (KNOWN_GATES.includes(g) && (r === 'pass' || r === 'reject')) {
      latestGate.set(g, r)
    }
  }

  const requiredGates: GateStatusItem[] = reqGateNames.map((g) => ({
    gate: g,
    status: latestGate.get(g) || 'pending'
  }))
  const passed = new Set(requiredGates.filter((g) => g.status === 'pass').map((g) => g.gate))

  const goalAcs = parseTable(extractSection(goalText, /^##\s+4\.\s*(?:Acceptance Criteria|验收标准)/i))
  const verifyRows = parseTable(extractSection(progressText, /^##\s+(?:Verification|验收结果)/i))
  const resultMap = new Map<string, { result: 'pass' | 'fail' | 'pending'; verifiedBy: string }>()
  for (const row of verifyRows) {
    const acId = row['ac id'] || row['ac 编号'] || row['id'] || row['编号'] || ''
    const rawRes = (row['result'] || row['结果'] || 'pending').toLowerCase()
    const res = rawRes === 'pass' || rawRes === 'fail' ? rawRes : 'pending'
    if (acId) {
      resultMap.set(acId, { result: res, verifiedBy: row['verified by'] || row['验证人'] || '' })
    }
  }

  const acs: AcItem[] = goalAcs.map((row) => {
    const acId = row['id'] || row['编号'] || row['ac 编号'] || ''
    const criterion =
      row['criterion (precondition -> action -> observable result)'] ||
      row['验收标准（前置条件 -> 操作 -> 可观测结果）'] ||
      row['criterion'] ||
      row['验收标准'] ||
      ''
    const verifyMode = (row['verify mode'] || row['验证方式'] || row['mode'] || '').toLowerCase()
    const matched = resultMap.get(acId)
    return {
      id: acId,
      criterion,
      verifyMode,
      result: matched?.result || 'pending',
      verifiedBy: matched?.verifiedBy || ''
    }
  })

  const acPass = acs.filter((a) => a.result === 'pass').length
  const acFail = acs.filter((a) => a.result === 'fail').length
  const acPending = acs.length - acPass - acFail

  const selfTest = getFieldAny(devFields, ['Self-Test Command & Result', '自测命令与结果'])
  const prLink = getFieldAny(reviewFields, ['PR Link', 'PR 链接'])
  const releaseDate = getFieldAny(retroFields, ['Release Date / Commit', '发布日期 / Commit'])

  let inferredStep = 'done'
  if (!passed.has('kickoff')) {
    inferredStep = 'kickoff'
  } else if (reqGateNames.includes('plan') && !passed.has('plan')) {
    inferredStep = 'plan'
  } else if (reqGateNames.includes('pr') && !passed.has('pr')) {
    inferredStep = !isPlaceholder(selfTest) || !isPlaceholder(prLink) ? 'review' : 'develop'
  } else if (!passed.has('verify')) {
    inferredStep = isPlaceholder(selfTest) && acPass === 0 ? 'develop' : 'verify'
  } else if (reqGateNames.includes('preprod') && !passed.has('preprod')) {
    inferredStep = 'preprod'
  } else if (isPlaceholder(releaseDate)) {
    inferredStep = 'retro'
  }

  const blockers: string[] = []
  const handoffBlocker = getFieldAny(handoffFields, ['Blockers', '当前阻塞'])
  if (
    handoffBlocker &&
    !/^(none|n\/a|无|-)$/i.test(handoffBlocker.trim()) &&
    !isPlaceholder(handoffBlocker)
  ) {
    blockers.push(handoffBlocker)
  }

  const goalTodos = (stripComments(goalText).match(/<TODO\b[^>]*>/gi) || []).length
  const planTodos = (stripComments(planText).match(/<TODO\b[^>]*>/gi) || []).length
  const sanity = (getFieldAny(sanityFields, ['Conclusion', '结论']) || '').toLowerCase()

  if (inferredStep === 'kickoff') {
    if (!['pass', 'partial'].includes(sanity)) {
      blockers.push('goal.md: Sanity Check conclusion is not pass/partial yet.')
    }
    if (goalTodos > 0) blockers.push(`goal.md: ${goalTodos} unresolved <TODO> placeholder(s).`)
  } else if (inferredStep === 'plan') {
    if (!fs.existsSync(planPath)) blockers.push('plan.md is required for this tier.')
    else if (planTodos > 0) blockers.push(`plan.md: ${planTodos} unresolved <TODO> placeholder(s).`)
  } else if (inferredStep === 'verify') {
    if (acFail > 0) blockers.push(`${acFail} AC(s) failed verification.`)
    if (acPending > 0) blockers.push(`${acPending} AC(s) still pending verification.`)
  }

  const nextStep = getFieldAny(handoffFields, ['Next Step', '下一步']) || ''
  const nextPrompt = buildNextPrompt(id, branch, inferredStep, blockers.length === 0)
  const repoStatuses = resolveRepos(projectRoot, cfg, reposField)

  return {
    id,
    title,
    tier,
    owner,
    branch,
    inferredStep,
    requiredGates,
    acTotal: acs.length,
    acPass,
    acFail,
    acPending,
    acs,
    repoStatuses,
    blockers,
    nextStep,
    nextPrompt
  }
}

function buildNextPrompt(id: string, branch: string, step: string, ready: boolean): string {
  switch (step) {
    case 'kickoff':
      return ready
        ? `Goal for "${id}" is ready. Run "ai-dev-kit card ${id} --gate kickoff" and request approval.`
        : `Use the kickoff skill on "${id}" to finish goal.md and numbered AC-xx.`
    case 'plan':
      return ready
        ? `Plan for "${id}" is ready. Run "ai-dev-kit card ${id} --gate plan" and request approval.`
        : `Use the plan skill on "${id}" to finish plan.md (reuse, contracts, test matrix, rollback).`
    case 'develop':
      return `Use the develop skill on "${id}" (branch "${branch}") and record self-test results.`
    case 'review':
      return `Open a fresh session (different model recommended) and run the review skill on "${id}".`
    case 'verify':
      return ready
        ? `All ACs passed for "${id}". Run "ai-dev-kit card ${id} --gate verify" and record Gate verify.`
        : `Use the verify skill on "${id}" to verify every AC and attach evidence in progress.md.`
    case 'preprod':
      return `Run preprod smoke checks for "${id}", then "ai-dev-kit card ${id} --gate preprod".`
    case 'retro':
      return `Use the retro skill on "${id}" to log release commit, effort, and promote lessons to AGENTS.md.`
    default:
      return `Task "${id}" is complete.`
  }
}

export function scanWorkspaceProgress(options: {
  workspacePath: string | null
  workspaceName: string
  gitBranch: string | null
  preferredTaskId: string | null
}): ProgressSnapshot {
  const updatedAt = Date.now()
  if (!options.workspacePath) {
    return {
      status: 'no-workspace',
      workspaceName: options.workspaceName,
      workspacePath: null,
      gitBranch: options.gitBranch,
      preset: 'solo',
      selectedTaskId: null,
      branchMatchedTaskId: null,
      tasks: [],
      updatedAt,
      errorMessage: null
    }
  }

  const found = findConfigRoot(options.workspacePath)
  if (!found) {
    return {
      status: 'uninitialized',
      workspaceName: options.workspaceName || path.basename(options.workspacePath),
      workspacePath: options.workspacePath,
      gitBranch: options.gitBranch,
      preset: 'solo',
      selectedTaskId: null,
      branchMatchedTaskId: null,
      tasks: [],
      updatedAt,
      errorMessage: null
    }
  }

  try {
    const cfg = loadKitConfig(found.configPath)
    const tasksRoot = path.resolve(found.projectRoot, cfg.docsDir, 'tasks')
    const tasks: TaskSummary[] = []

    if (fs.existsSync(tasksRoot)) {
      const entries = fs
        .readdirSync(tasksRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name))

      for (const entry of entries) {
        const dir = path.join(tasksRoot, entry.name)
        if (fs.existsSync(path.join(dir, 'goal.md')) || fs.existsSync(path.join(dir, 'progress.md'))) {
          tasks.push(scanTask(dir, found.projectRoot, cfg))
        }
      }
    }

    const activeBranch =
      options.gitBranch || gitCmd(found.projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])

    let branchMatchedTaskId: string | null = null
    if (activeBranch && activeBranch !== 'HEAD') {
      const tail = activeBranch.split('/').pop() || ''
      const matched = tasks.find(
        (t) =>
          t.id === activeBranch ||
          t.id === tail ||
          t.branch === activeBranch ||
          activeBranch.endsWith(`/${t.id}`)
      )
      branchMatchedTaskId = matched ? matched.id : null
    }

    let selectedTaskId: string | null = null
    if (options.preferredTaskId && tasks.some((t) => t.id === options.preferredTaskId)) {
      selectedTaskId = options.preferredTaskId
    } else if (branchMatchedTaskId) {
      selectedTaskId = branchMatchedTaskId
    } else if (tasks.length > 0) {
      const firstActive = tasks.find((t) => t.inferredStep !== 'done')
      selectedTaskId = (firstActive || tasks[0]).id
    }

    return {
      status: 'ready',
      workspaceName: options.workspaceName || path.basename(found.projectRoot),
      workspacePath: found.projectRoot,
      gitBranch: activeBranch,
      preset: cfg.preset,
      selectedTaskId,
      branchMatchedTaskId,
      tasks,
      updatedAt,
      errorMessage: null
    }
  } catch (err) {
    return {
      status: 'error',
      workspaceName: options.workspaceName,
      workspacePath: options.workspacePath,
      gitBranch: options.gitBranch,
      preset: 'solo',
      selectedTaskId: null,
      branchMatchedTaskId: null,
      tasks: [],
      updatedAt,
      errorMessage: err instanceof Error ? err.message : String(err)
    }
  }
}
