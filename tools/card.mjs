import path from 'node:path';
import {
  getGitInfo,
  KNOWN_GATES,
  loadConfig,
  parseCliArgs,
  resolveTaskDir,
  todayIso,
} from './lib/config.mjs';
import { isPlaceholder } from './lib/markdown.mjs';
import { evaluateTaskChecks, loadTask } from './lib/task.mjs';

export function runCard(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const gate = String(args.gate || '').toLowerCase();
  if (!KNOWN_GATES.includes(gate)) {
    console.error(`❌ Missing or invalid --gate "${gate}". Allowed: ${KNOWN_GATES.join(', ')}`);
    return 1;
  }

  const workDir = path.resolve(args.dir || process.cwd());
  const { config, projectRoot } = loadConfig(workDir);

  let resolved;
  try {
    resolved = resolveTaskDir(projectRoot, config, args._[0], workDir);
  } catch (err) {
    console.error(`❌ ${err.message}`);
    return 1;
  }

  const task = loadTask(resolved.dir, config);
  const git = getGitInfo(workDir);
  const relDir = path.relative(projectRoot, task.dir) || task.dir;
  const card = renderGateCard(task, gate, relDir, git);

  console.log(card);
  return 0;
}

function renderGateCard(task, gate, relDir, git) {
  const lines = [];
  const checkStage = gate === 'verify' || gate === 'preprod' ? 'verify' : gate === 'plan' ? 'plan' : 'kickoff';
  const check = evaluateTaskChecks(task, checkStage);

  lines.push(`### Gate Review Card: \`${gate}\` — ${task.id} (${task.title})`);
  lines.push('');
  lines.push(`- **Task ID**: \`${task.id}\` | **Tier**: \`${task.meta.tier}\` | **Owner**: ${task.meta.owner}`);
  lines.push(
    `- **Branch**: \`${task.meta.branch}\`${git.commit ? ` (HEAD: \`${git.branch}@${git.commit}\`)` : ''}`
  );
  lines.push(
    `- **Docs**: \`${path.join(relDir, 'goal.md')}\`` +
      (task.files.plan.exists ? `, \`${path.join(relDir, 'plan.md')}\`` : '') +
      `, \`${path.join(relDir, 'progress.md')}\``
  );
  lines.push(`- **Auto-Check (${checkStage})**: ${check.ok ? 'PASS' : `FAIL (${check.errors.length} issue(s))`}`);
  lines.push('');

  if (gate === 'kickoff') {
    lines.push('#### Kickoff Summary');
    lines.push(`- **Tier Reason**: ${task.meta.tierReason || '<missing>'}`);
    lines.push(`- **Estimate**: ${task.meta.estimate || '<missing>'}`);
    lines.push(`- **Sanity Check**: ${task.sanity.conclusion || '<missing>'}`);
    lines.push(`- **Acceptance Criteria (${task.goalAcs.length})**:`);
    for (const ac of task.goalAcs) {
      lines.push(`  - \`${ac.id}\` (${ac.verifyMode || '?'}): ${ac.criterion}`);
    }
  } else if (gate === 'plan') {
    lines.push('#### Technical Plan Summary');
    lines.push(`- **Summary**: ${task.plan.summary || '<missing>'}`);
    lines.push(`- **Test Matrix Coverage**: ${task.plan.testMatrix.length}/${task.goalAcs.length} AC mapped`);
  } else if (gate === 'pr') {
    lines.push('#### Code & Independent Review Summary');
    lines.push(`- **Changed Files**: ${task.dev.changedFiles || '<missing>'}`);
    lines.push(`- **Self-Test**: ${task.dev.selfTest || '<missing>'}`);
    lines.push(`- **Independent Reviewer / Session**: ${task.review.reviewer || '<missing>'}`);
    lines.push(`- **PR Link**: ${task.review.prLink || '<missing>'}`);
  } else if (gate === 'verify') {
    const manualAcs = task.goalAcs.filter((a) => a.verifyMode === 'manual');
    const allAcPass =
      task.acSummary.total > 0 &&
      task.acSummary.pending === 0 &&
      task.acSummary.fail === 0 &&
      task.acSummary.missingInProgress.length === 0;
    const manualVerified =
      manualAcs.length === 0
        ? 'N/A (no manual ACs)'
        : task.acSummary.manualWithoutHuman.length === 0 && allAcPass
          ? `YES (${manualAcs.length} manual AC verified)`
          : `NO (missing human verification on: ${task.acSummary.manualWithoutHuman.join(', ') || 'pending'})`;
    const noFailedAcs = task.acSummary.fail === 0 ? 'YES (0 failed)' : `NO (${task.acSummary.fail} failed)`;
    const selfTestDone = !isPlaceholder(task.dev.selfTest) ? `YES (${task.dev.selfTest})` : 'NO (missing self-test)';
    const reviewDone = !task.review.required
      ? `Optional for small tier (${isPlaceholder(task.review.reviewer) ? 'not recorded' : task.review.reviewer})`
      : !isPlaceholder(task.review.reviewer)
        ? `YES (${task.review.reviewer})`
        : 'NO (required independent review missing)';

    lines.push('#### 5-Point Verification Self-Check');
    lines.push(
      `1. **All ACs passed with 0 pending?** ${allAcPass ? 'YES' : 'NO'} (${task.acSummary.pass}/${task.acSummary.total} pass, ${task.acSummary.pending} pending)`
    );
    lines.push(`2. **Manual ACs verified by a human?** ${manualVerified}`);
    lines.push(`3. **All failed ACs returned to dev and resolved?** ${noFailedAcs}`);
    lines.push(`4. **Self-test command & result recorded?** ${selfTestDone}`);
    lines.push(`5. **Independent review recorded (fresh session)?** ${reviewDone}`);
  } else if (gate === 'preprod') {
    lines.push('#### Pre-Production Readiness');
    lines.push(`- **Verify Gate Passed**: ${task.passedGates.has('verify') ? 'YES' : 'NO'}`);
    lines.push(`- **AC Pass Rate**: ${task.acSummary.pass}/${task.acSummary.total}`);
    lines.push('- **Staging / Canary Smoke Check**: <confirm before approval>');
  }

  if (!check.ok) {
    lines.push('');
    lines.push('#### Blocking Check Issues');
    for (const err of check.errors) {
      lines.push(`- [ ] ${err}`);
    }
  }

  lines.push('');
  lines.push('#### Record Approval (run after human approval)');
  lines.push(
    `\`ai-dev-kit gate ${task.id} --gate ${gate} --result pass --approver "<approver>" --reason "<reason>"${git.commit ? ` --evidence "commit ${git.commit}"` : ''}\``
  );
  lines.push('');
  lines.push('#### Gate Log Row (manual fallback)');
  lines.push(
    `\`| ${todayIso()} | ${gate} | pass | <reason> | <approver> | ${git.commit ? `commit ${git.commit}` : '<evidence>'} |\``
  );
  lines.push('');

  return lines.join('\n');
}

function printHelp() {
  console.log(`Usage: ai-dev-kit card [task-id-or-path] --gate <gate> [options]

Generate a copy-ready Markdown Gate Review Card with auto-computed checks.

Options:
  --gate <kickoff|plan|pr|verify|preprod>  Target gate (required)
  --dir <path>                             Project root directory
`);
}
