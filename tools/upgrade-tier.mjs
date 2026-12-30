import fs from 'node:fs';
import path from 'node:path';
import {
  getDefaultOwner,
  loadConfig,
  parseCliArgs,
  resolveTaskDir,
  resolveTemplatePath,
  todayIso,
} from './lib/config.mjs';
import { renderTemplate } from './lib/markdown.mjs';
import { loadTask } from './lib/task.mjs';

const TIER_RANK = { small: 1, medium: 2, large: 3 };

export function runUpgradeTier(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const targetTier = String(args.to || '').toLowerCase();
  if (!['medium', 'large'].includes(targetTier)) {
    console.error('❌ Missing or invalid --to <medium|large>.');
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
  const currentTier = task.meta.tier || 'small';
  if ((TIER_RANK[targetTier] || 0) <= (TIER_RANK[currentTier] || 0)) {
    console.error(
      `❌ Cannot upgrade task "${task.id}" from "${currentTier}" to "${targetTier}". Target tier must be higher.`
    );
    return 1;
  }

  const reason = String(args.reason || `Scope/risk increased (${currentTier} -> ${targetTier})`).trim();
  const approver = String(args.approver || getDefaultOwner(projectRoot)).trim();
  const date = todayIso();

  // 1. Update goal.md Tier & Tier Reason
  const goalPath = task.files.goal.path;
  const goalText = fs.readFileSync(goalPath, 'utf8');
  const isZh = /^#\s*目标[:：]/m.test(goalText) || /^-\s*任务分级\s*[:：]/m.test(goalText);
  const lang = isZh ? 'zh' : String(config.lang || 'en').toLowerCase() === 'zh' ? 'zh' : 'en';

  const updatedGoal = updateGoalTier(goalText, targetTier, reason);
  fs.writeFileSync(goalPath, updatedGoal, 'utf8');

  // 2. Create plan.md if missing and now required
  let createdPlan = false;
  const newGates = config.tiers?.[targetTier]?.gates || ['kickoff', 'plan', 'pr', 'verify'];
  if (newGates.includes('plan') && !task.files.plan.exists) {
    const planTpl = fs.readFileSync(resolveTemplatePath(path.join('task', 'plan.md'), lang), 'utf8');
    let planContent = renderTemplate(planTpl, {
      TASK_ID: task.id,
      TITLE: task.title.replace(new RegExp(`\\s*[\\(（]${escapeRegExp(task.id)}[\\)）]\\s*$`), ''),
    });
    if (task.goalAcs.length > 0) {
      planContent = syncTestMatrixAcs(planContent, task.goalAcs, isZh);
    }
    fs.writeFileSync(task.files.plan.path, planContent, 'utf8');
    createdPlan = true;
  }

  // 3. Append Change Log row & refresh Handoff Header in progress.md
  if (task.files.progress.exists) {
    const progressPath = task.files.progress.path;
    let progressText = fs.readFileSync(progressPath, 'utf8');
    const reapprove = newGates.includes('plan') ? (isZh ? '是' : 'Yes') : isZh ? '否' : 'No';
    const changeRow = `| ${date} | ${isZh ? '任务升档' : 'Tier Upgrade'} | ${sanitizeCell(`${currentTier} -> ${targetTier}: ${reason}`)} | ${reapprove} | ${sanitizeCell(approver)} |`;
    progressText = appendChangeLogRow(progressText, changeRow);
    fs.writeFileSync(progressPath, progressText, 'utf8');

    const refreshed = loadTask(resolved.dir, config);
    progressText = updateHandoffOnUpgrade(progressText, refreshed, currentTier, targetTier, date, isZh);
    fs.writeFileSync(progressPath, progressText, 'utf8');
  }

  const finalTask = loadTask(resolved.dir, config);
  console.log(`\n✅ Upgraded task "${task.id}" tier: ${currentTier} -> ${targetTier}`);
  console.log(`   Required Gates: ${finalTask.requiredGates.join(' -> ')}`);
  console.log(`   plan.md:        ${createdPlan ? 'created (ACs pre-populated)' : task.files.plan.exists ? 'already exists' : 'not required'}`);
  console.log(`   Current Step:   ${finalTask.inferredStep}`);
  console.log(`   Change Log:     recorded in progress.md\n`);

  return 0;
}

function updateGoalTier(goalText, targetTier, reason) {
  const lines = goalText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*-\s+Tier\s*:/i.test(lines[i])) {
      lines[i] = `- Tier: \`${targetTier}\` <!-- small | medium | large -->`;
    } else if (/^\s*-\s+任务分级\s*[:：]/.test(lines[i])) {
      lines[i] = `- 任务分级：\`${targetTier}\` <!-- small | medium | large -->`;
    } else if (/^\s*-\s+Tier Reason\s*:/i.test(lines[i])) {
      lines[i] = `- Tier Reason: \`${reason}\``;
    } else if (/^\s*-\s+分级理由\s*[:：]/.test(lines[i])) {
      lines[i] = `- 分级理由：\`${reason}\``;
    }
  }
  return lines.join('\n');
}

function syncTestMatrixAcs(planContent, goalAcs, isZh) {
  const lines = planContent.split(/\r?\n/);
  let sectionStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+4\.\s*(?:Test Matrix|测试矩阵)/i.test(lines[i].trim())) {
      sectionStart = i;
      break;
    }
  }
  if (sectionStart === -1) return planContent;

  let sectionEnd = lines.length;
  for (let i = sectionStart + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      sectionEnd = i;
      break;
    }
  }

  let sepIdx = -1;
  for (let i = sectionStart + 1; i < sectionEnd; i++) {
    if (/^\|(?:-+\|)+$/.test(lines[i].trim())) {
      sepIdx = i;
      break;
    }
  }
  if (sepIdx === -1) return planContent;

  let tableEnd = sepIdx + 1;
  while (tableEnd < sectionEnd && lines[tableEnd].trim().startsWith('|')) {
    tableEnd++;
  }

  const newRows = goalAcs.map((ac) => {
    const mode = ac.verifyMode === 'manual' ? 'manual' : 'unit / e2e';
    const expected = ac.criterion ? sanitizeCell(ac.criterion) : '<TODO>';
    return `| ${ac.id} | ${mode} | \`<TODO>\` | ${isZh ? expected : expected} |`;
  });

  lines.splice(sepIdx + 1, tableEnd - (sepIdx + 1), ...newRows);
  return lines.join('\n');
}

function appendChangeLogRow(markdown, row) {
  const lines = markdown.split(/\r?\n/);
  let sectionStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+(?:Change Log|变更记录)(?:\s|$)/i.test(lines[i].trim())) {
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

  let lastTableLine = -1;
  for (let i = sectionStart + 1; i < sectionEnd; i++) {
    if (lines[i].trim().startsWith('|')) {
      lastTableLine = i;
    }
  }
  if (lastTableLine === -1) return markdown;

  lines.splice(lastTableLine + 1, 0, row);
  return lines.join('\n');
}

function updateHandoffOnUpgrade(markdown, task, fromTier, toTier, date, isZh) {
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

  const nextStepText =
    task.inferredStep === 'plan'
      ? isZh
        ? `已由 ${fromTier} 升档为 ${toTier}，请补齐 plan.md 并申请 plan 关口审批`
        : `Upgraded from ${fromTier} to ${toTier}; complete plan.md and request Gate plan approval`
      : isZh
        ? `已由 ${fromTier} 升档为 ${toTier}，按新关口要求推进（${task.requiredGates.join(' -> ')}）`
        : `Upgraded from ${fromTier} to ${toTier}; follow updated gates (${task.requiredGates.join(' -> ')})`;

  for (let i = sectionStart + 1; i < sectionEnd; i++) {
    const line = lines[i];
    if (/^\s*-\s+Current Owner\s*:/i.test(line)) {
      lines[i] = line.replace(/\(Updated:\s*\d{4}-\d{2}-\d{2}\)/i, `(Updated: ${date})`);
    } else if (/^\s*-\s+当前负责\s*[:：]/.test(line)) {
      lines[i] = line.replace(/（更新：\d{4}-\d{2}-\d{2}）/, `（更新：${date}）`);
    } else if (/^\s*-\s+Current Step\s*:/i.test(line)) {
      lines[i] = `- Current Step: ${task.inferredStep}`;
    } else if (/^\s*-\s+当前步骤\s*[:：]/.test(line)) {
      lines[i] = `- 当前步骤：${task.inferredStep}`;
    } else if (/^\s*-\s+Next Step\s*:/i.test(line)) {
      lines[i] = `- Next Step: ${nextStepText}`;
    } else if (/^\s*-\s+下一步\s*[:：]/.test(line)) {
      lines[i] = `- 下一步：${nextStepText}`;
    }
  }

  return lines.join('\n');
}

function sanitizeCell(value) {
  return String(value || '')
    .replace(/\|/g, '/')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function printHelp() {
  console.log(`Usage: ai-dev-kit upgrade-tier [task-id-or-path] --to <medium|large> [options]

Upgrade a task's tier mid-flight: updates goal.md, scaffolds plan.md (with existing ACs) if needed,
records a Change Log entry, and refreshes Handoff Header.

Options:
  --to <medium|large>      Target tier (must be higher than current tier)
  --reason <text>          Reason for upgrading tier
  --approver <name>        Person confirming the upgrade (default: git user.name)
  --dir <path>             Project root directory
`);
}
