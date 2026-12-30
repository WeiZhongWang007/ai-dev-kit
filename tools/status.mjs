import fs from 'node:fs';
import path from 'node:path';
import {
  getDocsRoot,
  getGitInfo,
  listTaskDirs,
  loadConfig,
  parseCliArgs,
  resolveTaskDir,
  resolveTaskRepos,
} from './lib/config.mjs';
import { renderHtmlDashboard } from './lib/dashboard.mjs';
import { isPlaceholder } from './lib/markdown.mjs';
import { evaluateTaskChecks, loadTask } from './lib/task.mjs';

export function runStatus(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const workDir = path.resolve(args.dir || process.cwd());
  const { config, projectRoot } = loadConfig(workDir);

  if (args.html) {
    return generateHtmlStatus(projectRoot, config, args, workDir);
  }

  if (args.all) {
    return listAllStatus(projectRoot, config, Boolean(args.json), workDir);
  }

  let resolved;
  try {
    resolved = resolveTaskDir(projectRoot, config, args._[0], workDir);
  } catch (err) {
    console.error(`❌ ${err.message}`);
    return 1;
  }

  const task = loadTask(resolved.dir, config);
  const payload = buildTaskPayload(task, resolved.resolvedBy, projectRoot, config, workDir);

  if (args.json) {
    console.log(JSON.stringify(payload, null, 2));
    return 0;
  }

  printSingleStatus(payload, task);
  return 0;
}

function buildTaskPayload(task, resolvedBy, projectRoot, config, workDir) {
  const check = evaluateTaskChecks(task, 'auto');
  const git = getGitInfo(workDir);
  const repoStatuses = resolveTaskRepos(projectRoot, config, task.meta.repos);
  const nextPrompt = buildNextPrompt(task, check);

  return {
    id: task.id,
    title: task.title,
    dir: path.relative(projectRoot, task.dir) || task.dir,
    resolvedBy,
    preset: config.preset,
    tier: task.meta.tier,
    owner: task.meta.owner,
    branch: task.meta.branch,
    gitBranch: git.branch,
    gitCommit: git.commit,
    repoStatuses,
    inferredStep: task.inferredStep,
    handoffStep: task.handoff.currentStep,
    requiredGates: task.requiredGates.map((g) => ({
      gate: g,
      status: task.latestGateResult.get(g)?.result || 'pending',
    })),
    acSummary: task.acSummary,
    blockers: computeBlockers(task, check),
    check,
    nextPrompt,
  };
}

function generateHtmlStatus(projectRoot, config, args, workDir) {
  const payloads = [];

  if (args._[0] && !args.all) {
    let resolved;
    try {
      resolved = resolveTaskDir(projectRoot, config, args._[0], workDir);
    } catch (err) {
      console.error(`❌ ${err.message}`);
      return 1;
    }
    const task = loadTask(resolved.dir, config);
    payloads.push(buildTaskPayload(task, resolved.resolvedBy, projectRoot, config, workDir));
  } else {
    const dirs = listTaskDirs(projectRoot, config);
    for (const entry of dirs) {
      const task = loadTask(entry.dir, config);
      payloads.push(buildTaskPayload(task, 'workspace', projectRoot, config, workDir));
    }
  }

  const outPath =
    typeof args.html === 'string'
      ? path.resolve(workDir, args.html)
      : path.join(getDocsRoot(projectRoot, config), 'dashboard.html');

  const html = renderHtmlDashboard({
    projectName: path.basename(projectRoot),
    preset: config.preset,
    generatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    tasks: payloads,
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');

  const relOut = path.relative(workDir, outPath) || outPath;
  console.log(`\n📊 Generated HTML dashboard (${payloads.length} task(s)) at ${relOut}\n`);
  return 0;
}

function listAllStatus(projectRoot, config, asJson, workDir) {
  const dirs = listTaskDirs(projectRoot, config);
  const rows = dirs.map((entry) => {
    const task = loadTask(entry.dir, config);
    const payload = buildTaskPayload(task, 'workspace', projectRoot, config, workDir);
    return {
      id: task.id,
      title: task.title,
      tier: task.meta.tier,
      step: task.inferredStep,
      gatesPassed: `${task.passedGates.size}/${task.requiredGates.length}`,
      ac: `${task.acSummary.pass}/${task.acSummary.total}`,
      repos: payload.repoStatuses.length,
      blockers: payload.blockers.length,
      repoStatuses: payload.repoStatuses,
    };
  });

  if (asJson) {
    console.log(JSON.stringify(rows, null, 2));
    return 0;
  }

  if (rows.length === 0) {
    console.log('No tasks found. Run "ai-dev-kit new <task-id> --title \\"...\\"" to create one.');
    return 0;
  }

  console.log('\nID                   | Tier   | Step     | Gates | AC    | Blockers | Title');
  console.log('---------------------|--------|----------|-------|-------|----------|------');
  for (const r of rows) {
    console.log(
      `${r.id.padEnd(20)} | ${r.tier.padEnd(6)} | ${r.step.padEnd(8)} | ${r.gatesPassed.padEnd(5)} | ${r.ac.padEnd(5)} | ${String(r.blockers).padEnd(8)} | ${r.title}`
    );
  }
  console.log('');
  return 0;
}

function computeBlockers(task, check) {
  const list = [];
  if (
    task.handoff.blockers &&
    !/^(none|n\/a|无|-)$/i.test(task.handoff.blockers.trim()) &&
    !isPlaceholder(task.handoff.blockers)
  ) {
    list.push(`Handoff Blocker: ${task.handoff.blockers}`);
  }
  for (const err of check.errors) {
    list.push(err);
  }
  return list;
}

function buildNextPrompt(task, check) {
  const dirRef = task.id;
  switch (task.inferredStep) {
    case 'kickoff':
      return check.ok
        ? `Goal for task "${dirRef}" passed checks. Run "ai-dev-kit card ${dirRef} --gate kickoff" and ask for Gate kickoff approval.`
        : `Use the kickoff skill on task "${dirRef}" to complete goal.md, define AC-xx, and fix ${check.errors.length} check issue(s).`;
    case 'plan':
      return check.ok
        ? `Plan for task "${dirRef}" passed checks. Run "ai-dev-kit card ${dirRef} --gate plan" and ask for Gate plan approval.`
        : `Use the plan skill on task "${dirRef}" to complete plan.md (reuse check, contracts, AC test matrix, rollback).`;
    case 'develop':
      return `Use the develop skill on task "${dirRef}" on branch "${task.meta.branch}". Implement per goal.md/plan.md and record self-test results in progress.md.`;
    case 'review':
      return `OPEN A FRESH SESSION (ideally a different model) and run the review skill on task "${dirRef}" (branch "${task.meta.branch}"). Do not let the author review their own code.`;
    case 'verify':
      return check.ok
        ? `All ACs passed for task "${dirRef}". Run "ai-dev-kit card ${dirRef} --gate verify" and record Gate verify approval.`
        : `Use the verify skill on task "${dirRef}" to execute every AC, attach evidence in progress.md, and resolve remaining pending/failed ACs.`;
    case 'preprod':
      return `Task "${dirRef}" passed verify. Run staging/preprod smoke checks, then "ai-dev-kit card ${dirRef} --gate preprod".`;
    case 'retro':
      return `Use the retro skill on task "${dirRef}" to record release commit, actual effort, and promote any pitfalls into AGENTS.md.`;
    default:
      return `Task "${dirRef}" is complete.`;
  }
}

function printSingleStatus(payload, task) {
  const gateBar = payload.requiredGates
    .map((g) => {
      const icon = g.status === 'pass' ? '✅' : g.status === 'reject' ? '❌' : '⬜';
      return `${icon} ${g.gate}`;
    })
    .join('  ->  ');

  console.log(`\n📌 Task: ${payload.id} — ${payload.title}`);
  console.log(`   Path:   ${payload.dir} (${payload.resolvedBy})`);
  console.log(`   Tier:   ${payload.tier} (${payload.preset} preset) | Owner: ${payload.owner}`);
  console.log(
    `   Branch: ${payload.branch}${payload.gitBranch ? ` (current git: ${payload.gitBranch}@${payload.gitCommit})` : ''}`
  );
  console.log(`   Step:   ${payload.inferredStep.toUpperCase()}`);
  console.log(`   Gates:  ${gateBar}`);
  console.log(
    `   ACs:    ${payload.acSummary.pass}/${payload.acSummary.total} pass` +
      (payload.acSummary.fail ? `, ${payload.acSummary.fail} fail` : '') +
      (payload.acSummary.pending ? `, ${payload.acSummary.pending} pending` : '')
  );

  if (payload.repoStatuses.length > 0) {
    console.log(`\n🗂️  Repos (${payload.repoStatuses.length}):`);
    for (const r of payload.repoStatuses) {
      if (!r.exists) {
        console.log(`   - ${r.name} (${r.relPath}): ❌ path not found`);
      } else if (!r.isGitRepo) {
        console.log(`   - ${r.name} (${r.relPath}): ℹ️  not a git repo`);
      } else {
        const dirtyTag = r.dirtyCount > 0 ? `⚠️  ${r.dirtyCount} uncommitted` : '✅ clean';
        const branchMismatch =
          payload.branch && !isPlaceholder(payload.branch) && r.branch !== payload.branch
            ? ` (target: ${payload.branch})`
            : '';
        console.log(`   - ${r.name}: ${r.branch}@${r.commit} | ${dirtyTag}${branchMismatch}`);
      }
    }
  }

  if (payload.blockers.length > 0) {
    console.log(`\n⚠️  Blockers / Issues (${payload.blockers.length}):`);
    for (const b of payload.blockers) {
      console.log(`   - ${b}`);
    }
  } else {
    console.log(`\n✅ No blockers for current stage (${payload.check.stage}).`);
  }

  if (task.handoff.nextStep && !isPlaceholder(task.handoff.nextStep)) {
    console.log(`\n📝 Recorded Next Step:\n   ${task.handoff.nextStep}`);
  }

  console.log(`\n🚀 Suggested Next Prompt:\n   ${payload.nextPrompt}\n`);
}

function printHelp() {
  console.log(`Usage: ai-dev-kit status [task-id-or-path] [options]

Inspect current task progress, gate status, AC coverage, multi-repo Git state, blockers, and next-step prompt.

Options:
  --all                    List all tasks in the workspace
  --json                   Output structured JSON
  --html [file]            Export a zero-dependency single-file HTML dashboard (default: .ai-kit/dashboard.html)
  --dir <path>             Project root directory
`);
}
