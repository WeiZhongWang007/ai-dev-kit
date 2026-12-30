import fs from 'node:fs';
import path from 'node:path';
import { KNOWN_GATES } from './config.mjs';
import {
  extractSection,
  findPlaceholders,
  getFieldAny,
  isPlaceholder,
  parseBulletFields,
  parseHeadingTitle,
  parseMarkdownTable,
} from './markdown.mjs';

export function loadTask(taskDir, config) {
  const goalPath = path.join(taskDir, 'goal.md');
  const planPath = path.join(taskDir, 'plan.md');
  const progressPath = path.join(taskDir, 'progress.md');

  const hasGoal = fs.existsSync(goalPath);
  const hasPlan = fs.existsSync(planPath);
  const hasProgress = fs.existsSync(progressPath);

  const goalText = hasGoal ? fs.readFileSync(goalPath, 'utf8') : '';
  const planText = hasPlan ? fs.readFileSync(planPath, 'utf8') : '';
  const progressText = hasProgress ? fs.readFileSync(progressPath, 'utf8') : '';

  const goalFields = parseBulletFields(goalText);
  const planFields = parseBulletFields(planText);

  const sanitySection = extractSection(goalText, /^##\s+2\.\s*(?:Sanity Check|合理性三问)/i);
  const sanityFields = parseBulletFields(sanitySection);
  const acSection = extractSection(goalText, /^##\s+4\.\s*(?:Acceptance Criteria|验收标准)/i);
  const rawGoalAcs = parseMarkdownTable(acSection);

  const goalAcs = rawGoalAcs.map((row) => ({
    id: row['id'] || row['编号'] || row['ac 编号'] || '',
    criterion:
      row['criterion (precondition -> action -> observable result)'] ||
      row['验收标准（前置条件 -> 操作 -> 可观测结果）'] ||
      row['criterion'] ||
      row['验收标准'] ||
      '',
    verifyMode: (row['verify mode'] || row['验证方式'] || row['mode'] || '').toLowerCase(),
  }));

  const handoffSection = extractSection(progressText, /^##\s+(?:Handoff Header|交接头)/i);
  const handoffFields = parseBulletFields(handoffSection);

  const gateLogSection = extractSection(progressText, /^##\s+(?:Gate Log|关口记录)/i);
  const rawGateLog = parseMarkdownTable(gateLogSection);
  const gateLog = rawGateLog.map((row) => ({
    date: row['date'] || row['日期'] || '',
    gate: (row['gate'] || row['关口'] || '').toLowerCase(),
    result: (row['result'] || row['结果'] || row['结论'] || '').toLowerCase(),
    reason: row['reason'] || row['原因'] || '',
    approver: row['approver'] || row['审批人'] || '',
    evidence: row['evidence'] || row['证据'] || '',
  }));

  const devSection = extractSection(progressText, /^##\s+(?:Development & Self-Test|开发与自测)/i);
  const devFields = parseBulletFields(devSection);

  const reviewSection = extractSection(progressText, /^##\s+(?:Independent Review|独立评审)/i);
  const reviewFields = parseBulletFields(reviewSection);

  const verifySection = extractSection(progressText, /^##\s+(?:Verification|验收结果)/i);
  const rawAcResults = parseMarkdownTable(verifySection);
  const acResults = rawAcResults.map((row) => ({
    acId: row['ac id'] || row['ac 编号'] || row['id'] || row['编号'] || '',
    result: (row['result'] || row['结果'] || '').toLowerCase(),
    verifiedBy: row['verified by'] || row['验证人'] || '',
    evidence: row['evidence'] || row['证据'] || '',
  }));

  const retroSection = extractSection(progressText, /^##\s+(?:Release & Retro|发布与复盘)/i);
  const retroFields = parseBulletFields(retroSection);

  const planTestMatrixSection = extractSection(planText, /^##\s+4\.\s*(?:Test Matrix|测试矩阵)/i);
  const planTestMatrix = parseMarkdownTable(planTestMatrixSection).map((row) => ({
    acId: row['ac id'] || row['ac 编号'] || row['id'] || row['编号'] || '',
    testType: row['test type'] || row['测试类型'] || '',
    location: row['test location / command'] || row['测试位置 / 命令'] || '',
    expected: row['expected result'] || row['预期结果'] || '',
  }));

  const tier = (getFieldAny(goalFields, ['Tier', '任务分级'], 'small') || 'small').toLowerCase();
  const tierCfg = config?.tiers?.[tier] || config?.tiers?.small || { gates: ['kickoff', 'verify'] };
  const requiredGates = [...(tierCfg.gates || ['kickoff', 'verify'])];

  const latestGateResult = new Map();
  for (const row of gateLog) {
    if (row.gate) {
      latestGateResult.set(row.gate, row);
    }
  }
  const passedGates = new Set(
    [...latestGateResult.entries()]
      .filter(([, row]) => row.result === 'pass')
      .map(([gate]) => gate)
  );

  const acSummary = summarizeAcs(goalAcs, acResults);

  const rawTitle = parseHeadingTitle(goalText) || parseHeadingTitle(progressText) || path.basename(taskDir);
  const title = rawTitle.replace(/^(?:Goal|Progress|Technical Plan|目标|进度|技术方案)[:：]\s*/i, '').trim();

  const task = {
    dir: taskDir,
    id: getFieldAny(goalFields, ['Task ID', '任务 ID']) || path.basename(taskDir),
    title,
    files: {
      goal: { path: goalPath, exists: hasGoal, placeholders: findPlaceholders(goalText) },
      plan: { path: planPath, exists: hasPlan, placeholders: findPlaceholders(planText) },
      progress: { path: progressPath, exists: hasProgress, placeholders: findPlaceholders(progressText) },
    },
    meta: {
      owner: getFieldAny(goalFields, ['Owner', '负责人']),
      tier,
      tierReason: getFieldAny(goalFields, ['Tier Reason', '分级理由']),
      estimate: getFieldAny(goalFields, ['Estimate', '预计耗时']),
      branch: getFieldAny(goalFields, ['Branch', '开发分支']),
      repos: getFieldAny(goalFields, ['Repos', '涉及仓库']),
      reviewers: getFieldAny(goalFields, ['Reviewers', '评审人']),
      created: getFieldAny(goalFields, ['Created', '创建日期']),
    },
    sanity: {
      conclusion: (getFieldAny(sanityFields, ['Conclusion', '结论']) || '').toLowerCase(),
    },
    goalAcs,
    plan: {
      required: requiredGates.includes('plan'),
      summary: getFieldAny(planFields, ['Plan Summary', '方案摘要']),
      testMatrix: planTestMatrix,
    },
    handoff: {
      currentOwner: getFieldAny(handoffFields, ['Current Owner', '当前负责']),
      currentStep: (getFieldAny(handoffFields, ['Current Step', '当前步骤']) || '').toLowerCase(),
      branchStatus: getFieldAny(handoffFields, ['Branch Status', '分支状态']),
      doing: getFieldAny(handoffFields, ['Doing', '正在做']),
      blockers: getFieldAny(handoffFields, ['Blockers', '当前阻塞']),
      nextStep: getFieldAny(handoffFields, ['Next Step', '下一步']),
      forbidden: getFieldAny(handoffFields, ['Forbidden', '严禁事项']),
    },
    requiredGates,
    gateLog,
    latestGateResult,
    passedGates,
    dev: {
      selfTest: getFieldAny(devFields, ['Self-Test Command & Result', '自测命令与结果']),
      changedFiles: getFieldAny(devFields, ['Changed Files Summary', '改动文件摘要']),
    },
    review: {
      required: requiredGates.includes('pr'),
      reviewer: getFieldAny(reviewFields, ['Reviewer / Session', '评审人 / 会话']),
      prLink: getFieldAny(reviewFields, ['PR Link', 'PR 链接']),
      findings: getFieldAny(reviewFields, ['Findings & Resolution', '问题与处理']),
    },
    acResults,
    acSummary,
    retro: {
      releaseDate: getFieldAny(retroFields, ['Release Date / Commit', '发布日期 / Commit']),
      actualEffort: getFieldAny(retroFields, ['Actual Effort', '实际耗时']),
      wentWell: getFieldAny(retroFields, ['What Went Well', '做得好的地方']),
      lessons: getFieldAny(retroFields, ['Lessons to Promote to AGENTS.md', '沉淀到 AGENTS.md 的经验']),
    },
  };

  task.inferredStep = inferCurrentStep(task);
  return task;
}

function summarizeAcs(goalAcs, acResults) {
  const resultById = new Map();
  for (const row of acResults) {
    if (row.acId) resultById.set(row.acId, row);
  }

  let pass = 0;
  let fail = 0;
  let pending = 0;
  const missingInProgress = [];
  const manualWithoutHuman = [];
  const invalidResults = [];

  for (const ac of goalAcs) {
    const res = resultById.get(ac.id);
    if (!res) {
      missingInProgress.push(ac.id);
      pending++;
      continue;
    }
    if (res.result === 'pass') {
      pass++;
    } else if (res.result === 'fail') {
      fail++;
    } else if (res.result === 'pending') {
      pending++;
    } else {
      invalidResults.push(`${ac.id}="${res.result}"`);
      pending++;
    }

    if (ac.verifyMode === 'manual' && res.result === 'pass' && isPlaceholder(res.verifiedBy)) {
      manualWithoutHuman.push(ac.id);
    }
  }

  const goalIds = new Set(goalAcs.map((a) => a.id));
  const extraInProgress = acResults
    .filter((r) => r.acId && !goalIds.has(r.acId))
    .map((r) => r.acId);

  return {
    total: goalAcs.length,
    pass,
    fail,
    pending,
    missingInProgress,
    extraInProgress,
    manualWithoutHuman,
    invalidResults,
  };
}

export function inferCurrentStep(task) {
  const { passedGates, requiredGates } = task;
  if (!passedGates.has('kickoff')) return 'kickoff';
  if (requiredGates.includes('plan') && !passedGates.has('plan')) return 'plan';
  if (requiredGates.includes('pr') && !passedGates.has('pr')) {
    if (!isPlaceholder(task.dev.selfTest) || !isPlaceholder(task.review.prLink)) {
      return 'review';
    }
    return 'develop';
  }
  if (!passedGates.has('verify')) {
    if (isPlaceholder(task.dev.selfTest) && task.acSummary.pass === 0) {
      return 'develop';
    }
    return 'verify';
  }
  if (requiredGates.includes('preprod') && !passedGates.has('preprod')) {
    return 'preprod';
  }
  if (isPlaceholder(task.retro.releaseDate)) {
    return 'retro';
  }
  return 'done';
}

export function evaluateTaskChecks(task, stage = 'auto') {
  const errors = [];
  const warnings = [];

  const effectiveStage = stage === 'auto' ? mapStepToStage(task.inferredStep) : stage;

  // Base file existence
  if (!task.files.goal.exists) errors.push('Missing required file: goal.md');
  if (!task.files.progress.exists) errors.push('Missing required file: progress.md');

  // Gate Log structural & ordering checks (always enforced)
  for (const row of task.gateLog) {
    if (!row.gate || !KNOWN_GATES.includes(row.gate)) {
      errors.push(`Gate Log contains unknown gate "${row.gate}". Allowed: ${KNOWN_GATES.join(', ')}`);
    }
    if (!['pass', 'reject'].includes(row.result)) {
      errors.push(`Gate Log "${row.gate}" has invalid result "${row.result}". Expected "pass" or "reject".`);
    }
    if (isPlaceholder(row.approver)) {
      errors.push(`Gate Log "${row.gate}" is missing an Approver.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      warnings.push(`Gate Log "${row.gate}" date "${row.date}" does not match YYYY-MM-DD.`);
    }
  }

  for (let i = 0; i < task.requiredGates.length; i++) {
    const gate = task.requiredGates[i];
    if (task.passedGates.has(gate)) {
      for (let j = 0; j < i; j++) {
        const prevGate = task.requiredGates[j];
        if (!task.passedGates.has(prevGate)) {
          errors.push(
            `Gate order violation: "${gate}" is marked pass before required prerequisite gate "${prevGate}".`
          );
        }
      }
    }
  }

  const checkKickoff = ['kickoff', 'plan', 'develop', 'review', 'verify', 'all'].includes(effectiveStage);
  const checkPlan = ['plan', 'develop', 'review', 'verify', 'all'].includes(effectiveStage);
  const checkVerify = ['verify', 'all'].includes(effectiveStage);

  if (checkKickoff && task.files.goal.exists) {
    if (isPlaceholder(task.meta.owner)) errors.push('goal.md: Owner is missing or placeholder.');
    if (!['small', 'medium', 'large'].includes(task.meta.tier)) {
      errors.push(`goal.md: Tier "${task.meta.tier}" must be small, medium, or large.`);
    }
    if (isPlaceholder(task.meta.tierReason)) errors.push('goal.md: Tier Reason is missing or placeholder.');
    if (isPlaceholder(task.meta.estimate)) errors.push('goal.md: Estimate is missing or placeholder.');
    if (isPlaceholder(task.meta.branch)) errors.push('goal.md: Branch is missing or placeholder.');

    if (!['pass', 'partial'].includes(task.sanity.conclusion)) {
      errors.push(
        `goal.md: Sanity Check Conclusion must be "pass" or "partial" (got "${task.sanity.conclusion || 'empty'}").`
      );
    }

    if (task.goalAcs.length === 0) {
      errors.push('goal.md: Define at least one Acceptance Criterion (AC-01) in section 4.');
    } else {
      for (const ac of task.goalAcs) {
        if (!/^AC-\d+$/i.test(ac.id)) {
          errors.push(`goal.md: Invalid AC ID "${ac.id}" (expected AC-01, AC-02, ...).`);
        }
        if (isPlaceholder(ac.criterion)) {
          errors.push(`goal.md: ${ac.id || 'AC'} criterion still contains placeholder text.`);
        }
        if (!['auto', 'manual'].includes(ac.verifyMode)) {
          errors.push(`goal.md: ${ac.id || 'AC'} Verify Mode must be "auto" or "manual" (got "${ac.verifyMode}").`);
        }
      }
    }

    if (task.files.goal.placeholders.count > 0) {
      errors.push(
        `goal.md: Contains ${task.files.goal.placeholders.count} unresolved <TODO> placeholder(s): ${task.files.goal.placeholders.samples.join(', ')}`
      );
    }
  }

  if (checkPlan) {
    if (task.plan.required && !task.files.plan.exists) {
      errors.push(`plan.md: Required for "${task.meta.tier}" tier tasks, but file is missing.`);
    }
    if (task.files.plan.exists) {
      if (isPlaceholder(task.plan.summary)) {
        errors.push('plan.md: Plan Summary is missing or placeholder.');
      }
      if (task.files.plan.placeholders.count > 0) {
        errors.push(
          `plan.md: Contains ${task.files.plan.placeholders.count} unresolved <TODO> placeholder(s).`
        );
      }
      const mappedAcs = new Set(task.plan.testMatrix.map((row) => row.acId));
      for (const ac of task.goalAcs) {
        if (ac.id && !mappedAcs.has(ac.id)) {
          warnings.push(`plan.md: Test Matrix does not list ${ac.id}.`);
        }
      }
    }
  }

  if (checkVerify && task.files.progress.exists) {
    for (const gate of task.requiredGates) {
      if (gate === 'verify' || gate === 'preprod') break;
      if (!task.passedGates.has(gate)) {
        errors.push(`progress.md: Prerequisite gate "${gate}" has not passed yet.`);
      }
    }

    if (isPlaceholder(task.dev.selfTest)) {
      errors.push('progress.md: Development & Self-Test command/result is missing.');
    }

    if (task.review.required && isPlaceholder(task.review.reviewer)) {
      errors.push('progress.md: Independent Review (Reviewer / Session) is required for this tier/preset.');
    }

    if (task.acSummary.missingInProgress.length > 0) {
      errors.push(
        `progress.md: Verification table is missing AC(s) from goal.md: ${task.acSummary.missingInProgress.join(', ')}`
      );
    }
    if (task.acSummary.extraInProgress.length > 0) {
      warnings.push(
        `progress.md: Verification table has extra AC(s) not in goal.md: ${task.acSummary.extraInProgress.join(', ')}`
      );
    }
    if (task.acSummary.invalidResults.length > 0) {
      errors.push(
        `progress.md: Invalid AC verification result(s): ${task.acSummary.invalidResults.join(', ')} (must be pass, fail, or pending).`
      );
    }
    if (task.acSummary.pending > 0) {
      errors.push(`progress.md: ${task.acSummary.pending} AC(s) are still pending verification.`);
    }
    if (task.acSummary.fail > 0) {
      errors.push(`progress.md: ${task.acSummary.fail} AC(s) failed verification — return to development.`);
    }

    for (const row of task.acResults) {
      if (row.result === 'pass') {
        if (isPlaceholder(row.verifiedBy)) {
          errors.push(`progress.md: ${row.acId} is marked pass without a valid "Verified By" value.`);
        }
        if (isPlaceholder(row.evidence)) {
          errors.push(`progress.md: ${row.acId} is marked pass without concrete Evidence.`);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    stage: effectiveStage,
    errors,
    warnings,
  };
}

function mapStepToStage(step) {
  switch (step) {
    case 'kickoff':
      return 'kickoff';
    case 'plan':
      return 'plan';
    case 'develop':
    case 'review':
      return 'develop';
    case 'verify':
    case 'preprod':
    case 'retro':
    case 'done':
      return 'verify';
    default:
      return 'kickoff';
  }
}
