import fs from 'node:fs';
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

export function runGate(argv) {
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

  let result = String(args.result || '').toLowerCase();
  if (!result && args.pass) result = 'pass';
  if (!result && args.reject) result = 'reject';
  if (!['pass', 'reject'].includes(result)) {
    console.error('❌ Missing or invalid --result. Use "--result pass" or "--result reject" (or --pass / --reject).');
    return 1;
  }

  const approver = String(args.approver || '').trim();
  if (!approver || isPlaceholder(approver)) {
    console.error('❌ Missing required --approver "<name>".');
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
  if (!task.files.progress.exists) {
    console.error(`❌ Missing progress.md at ${task.files.progress.path}`);
    return 1;
  }

  const force = Boolean(args.force);
  if (result === 'pass' && !force) {
    const errors = validateBeforePass(task, gate);
    if (errors.length > 0) {
      console.error(`\n❌ Cannot record Gate "${gate}" as pass (${errors.length} blocking issue(s)):\n`);
      for (const err of errors) {
        console.error(`   - ${err}`);
      }
      console.error('\nFix the issues above first, or pass --force only with explicit human override.\n');
      return 1;
    }
  }

  const git = getGitInfo(workDir);
  const date = todayIso();
  const reason = String(args.reason || (result === 'pass' ? 'Approved' : 'Changes requested')).trim();
  const evidence = String(
    args.evidence || (git.commit ? `commit ${git.commit}` : `${gate} reviewed`)
  ).trim();

  const progressPath = task.files.progress.path;
  const original = fs.readFileSync(progressPath, 'utf8');
  const isZh = /^##\s+关口记录/m.test(original) || /^##\s+交接头/m.test(original);

  const row = `| ${date} | ${gate} | ${result} | ${sanitizeCell(reason)} | ${sanitizeCell(approver)} | ${sanitizeCell(evidence)} |`;
  const withRow = appendGateRow(original, row);
  fs.writeFileSync(progressPath, withRow, 'utf8');

  // Re-load task to compute the new inferred step cleanly
  const updatedTask = loadTask(resolved.dir, config);
  const nextStepText = describeNextStep(updatedTask, gate, result, reason, isZh);
  const finalContent = updateHandoffHeader(withRow, {
    step: updatedTask.inferredStep,
    date,
    nextStep: nextStepText,
    blocker: result === 'reject' ? `Gate ${gate} rejected: ${reason}` : null,
    clearGateReject: result === 'pass' ? gate : null,
    isZh,
  });
  fs.writeFileSync(progressPath, finalContent, 'utf8');

  console.log(`\n✅ Recorded Gate "${gate}" = ${result.toUpperCase()} for task "${task.id}"`);
  console.log(`   Row:          ${row}`);
  console.log(`   Current Step: ${updatedTask.inferredStep}`);
  console.log(`   Next Step:    ${nextStepText}\n`);
  return 0;
}

function validateBeforePass(task, gate) {
  const errors = [];

  const gateIdx = task.requiredGates.indexOf(gate);
  if (gateIdx > 0) {
    for (let i = 0; i < gateIdx; i++) {
      const prev = task.requiredGates[i];
      if (!task.passedGates.has(prev)) {
        errors.push(`Prerequisite gate "${prev}" must pass before "${gate}".`);
      }
    }
  }

  const stageMap = {
    kickoff: 'kickoff',
    plan: 'plan',
    pr: 'develop',
    verify: 'verify',
    preprod: 'verify',
  };
  const check = evaluateTaskChecks(task, stageMap[gate] || 'auto');
  errors.push(...check.errors);

  if (gate === 'pr') {
    if (isPlaceholder(task.dev.selfTest)) {
      errors.push('progress.md: Record Development & Self-Test command/result before Gate pr.');
    }
    if (isPlaceholder(task.review.reviewer)) {
      errors.push('progress.md: Record Independent Review (Reviewer / Session) before Gate pr.');
    }
  }

  if (gate === 'preprod' && !task.passedGates.has('verify')) {
    errors.push('Gate "verify" must pass before recording Gate "preprod".');
  }

  return errors;
}

function appendGateRow(markdown, row) {
  const lines = markdown.split(/\r?\n/);
  let sectionStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+(?:Gate Log|关口记录)(?:\s|$)/i.test(lines[i].trim())) {
      sectionStart = i;
      break;
    }
  }
  if (sectionStart === -1) {
    throw new Error('Could not find "## Gate Log" or "## 关口记录" section in progress.md.');
  }

  let sectionEnd = lines.length;
  for (let i = sectionStart + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      sectionEnd = i;
      break;
    }
  }

  let lastTableLine = -1;
  for (let i = sectionStart + 1; i < sectionEnd; i++) {
    if (lines[i].trim().startsWith('|')) {
      lastTableLine = i;
    }
  }

  if (lastTableLine === -1) {
    throw new Error('Gate Log table header not found inside Gate Log section.');
  }

  lines.splice(lastTableLine + 1, 0, row);
  return lines.join('\n');
}

function updateHandoffHeader(markdown, { step, date, nextStep, blocker, clearGateReject, isZh }) {
  const lines = markdown.split(/\r?\n/);
  let sectionStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+(?:Handoff Header|交接头)(?:\s|$)/i.test(lines[i].trim())) {
      sectionStart = i;
      break;
    }
  }
  if (sectionStart === -1) return markdown;

  let sectionEnd = lines.length;
  for (let i = sectionStart + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      sectionEnd = i;
      break;
    }
  }

  for (let i = sectionStart + 1; i < sectionEnd; i++) {
    const line = lines[i];
    if (/^\s*-\s+Current Owner\s*:/i.test(line)) {
      lines[i] = line.replace(/\(Updated:\s*\d{4}-\d{2}-\d{2}\)/i, `(Updated: ${date})`);
    } else if (/^\s*-\s+当前负责\s*[:：]/.test(line)) {
      lines[i] = line.replace(/（更新：\d{4}-\d{2}-\d{2}）/, `（更新：${date}）`);
    } else if (/^\s*-\s+Current Step\s*:/i.test(line)) {
      lines[i] = `- Current Step: ${step}`;
    } else if (/^\s*-\s+当前步骤\s*[:：]/.test(line)) {
      lines[i] = `- 当前步骤：${step}`;
    } else if (/^\s*-\s+Next Step\s*:/i.test(line)) {
      lines[i] = `- Next Step: ${nextStep}`;
    } else if (/^\s*-\s+下一步\s*[:：]/.test(line)) {
      lines[i] = `- 下一步：${nextStep}`;
    } else if (blocker && /^\s*-\s+Blockers\s*:/i.test(line)) {
      lines[i] = `- Blockers: ${blocker}`;
    } else if (blocker && /^\s*-\s+当前阻塞\s*[:：]/.test(line)) {
      lines[i] = `- 当前阻塞：${blocker}`;
    } else if (clearGateReject && /^\s*-\s+Blockers\s*:/i.test(line) && line.includes(`Gate ${clearGateReject} rejected:`)) {
      lines[i] = `- Blockers: ${isZh ? '无' : 'None'}`;
    } else if (clearGateReject && /^\s*-\s+当前阻塞\s*[:：]/.test(line) && line.includes(`Gate ${clearGateReject} rejected:`)) {
      lines[i] = '- 当前阻塞：无';
    }
  }

  return lines.join('\n');
}

function describeNextStep(task, gate, result, reason, isZh) {
  if (result === 'reject') {
    return isZh
      ? `根据 ${gate} 关口打回意见修改（${reason}），完成后重新申请 ${gate} 关口`
      : `Address Gate ${gate} rejection feedback (${reason}) and re-submit Gate ${gate}`;
  }

  if (isZh) {
    switch (task.inferredStep) {
      case 'plan':
        return '完成 `plan.md` 技术方案并申请 `plan` 关口审批';
      case 'develop':
        return `在分支 \`${task.meta.branch}\` 上开发并记录自测结果`;
      case 'review':
        return '新开独立会话执行代码评审并申请 `pr` 关口审批';
      case 'verify':
        return '逐条执行 AC 验收、补充证据并申请 `verify` 关口审批';
      case 'preprod':
        return '完成预发布冒烟验证并申请 `preprod` 关口审批';
      case 'retro':
        return '记录发布 Commit、实际耗时并将经验沉淀到 `AGENTS.md`';
      default:
        return '已完成';
    }
  }

  switch (task.inferredStep) {
    case 'plan':
      return 'Complete `plan.md` and request Gate `plan` approval';
    case 'develop':
      return `Implement on branch \`${task.meta.branch}\` and record self-test results`;
    case 'review':
      return 'Open a fresh session for independent review and request Gate `pr` approval';
    case 'verify':
      return 'Verify every AC with evidence and request Gate `verify` approval';
    case 'preprod':
      return 'Run staging/preprod smoke checks and request Gate `preprod` approval';
    case 'retro':
      return 'Record release commit, actual effort, and promote lessons to `AGENTS.md`';
    default:
      return 'Done';
  }
}

function sanitizeCell(value) {
  return String(value || '')
    .replace(/\|/g, '/')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function printHelp() {
  console.log(`Usage: ai-dev-kit gate [task-id-or-path] --gate <gate> --result <pass|reject> --approver "<name>" [options]

Validate prerequisites, append a Gate Log entry to progress.md, and update Handoff Header automatically.

Options:
  --gate <kickoff|plan|pr|verify|preprod>  Target gate (required)
  --result <pass|reject>                   Gate outcome (or use --pass / --reject)
  --approver <name>                        Human approver name (required)
  --reason <text>                          Short approval or rejection reason
  --evidence <text>                        Evidence link/commit (default: current git commit)
  --force                                  Bypass pre-pass check errors (use only with explicit override)
  --dir <path>                             Project root directory
`);
}
