import fs from 'node:fs';
import path from 'node:path';
import { KNOWN_GATES } from './config.mjs';
import {
  extractSection,
  findPlaceholders,
  getField,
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

  const sanitySection = extractSection(goalText, /^##\s+2\.\s*Sanity Check/i);
  const sanityFields = parseBulletFields(sanitySection);
  const acSection = extractSection(goalText, /^##\s+4\.\s*Acceptance Criteria/i);
  const rawGoalAcs = parseMarkdownTable(acSection);

  const goalAcs = rawGoalAcs.map((row) => ({
    id: row['id'] || '',
    criterion:
      row['criterion (precondition -> action -> observable result)'] ||
      row['criterion'] ||
      '',
    verifyMode: (row['verify mode'] || row['mode'] || '').toLowerCase(),
  }));

  const handoffSection = extractSection(progressText, /^##\s+Handoff Header/i);
  const handoffFields = parseBulletFields(handoffSection);

  const gateLogSection = extractSection(progressText, /^##\s+Gate Log/i);
  const rawGateLog = parseMarkdownTable(gateLogSection);
  const gateLog = rawGateLog.map((row) => ({
    date: row['date'] || '',
    gate: (row['gate'] || '').toLowerCase(),
    result: (row['result'] || '').toLowerCase(),
    reason: row['reason'] || '',
    approver: row['approver'] || '',
    evidence: row['evidence'] || '',
  }));

  const devSection = extractSection(progressText, /^##\s+Development & Self-Test/i);
  const devFields = parseBulletFields(devSection);

  const reviewSection = extractSection(progressText, /^##\s+Independent Review/i);
  const reviewFields = parseBulletFields(reviewSection);

  const verifySection = extractSection(progressText, /^##\s+Verification/i);
  const rawAcResults = parseMarkdownTable(verifySection);
  const acResults = rawAcResults.map((row) => ({
    acId: row['ac id'] || row['id'] || '',
    result: (row['result'] || '').toLowerCase(),
    verifiedBy: row['verified by'] || '',
    evidence: row['evidence'] || '',
  }));

  const retroSection = extractSection(progressText, /^##\s+Release & Retro/i);
  const retroFields = parseBulletFields(retroSection);

  const planTestMatrixSection = extractSection(planText, /^##\s+4\.\s*Test Matrix/i);
  const planTestMatrix = parseMarkdownTable(planTestMatrixSection).map((row) => ({
    acId: row['ac id'] || row['id'] || '',
    testType: row['test type'] || '',
    location: row['test location / command'] || '',
    expected: row['expected result'] || '',
  }));

  const tier = (getField(goalFields, 'Tier', 'small') || 'small').toLowerCase();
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
  const title = rawTitle.replace(/^(Goal|Progress|Technical Plan):\s*/i, '').trim();

  const task = {
    dir: taskDir,
    id: getField(goalFields, 'Task ID') || path.basename(taskDir),
    title,
    files: {
      goal: { path: goalPath, exists: hasGoal, placeholders: findPlaceholders(goalText) },
      plan: { path: planPath, exists: hasPlan, placeholders: findPlaceholders(planText) },
      progress: { path: progressPath, exists: hasProgress, placeholders: findPlaceholders(progressText) },
    },
    meta: {
      owner: getField(goalFields, 'Owner'),
      tier,
      tierReason: getField(goalFields, 'Tier Reason'),
      estimate: getField(goalFields, 'Estimate'),
      branch: getField(goalFields, 'Branch'),
      repos: getField(goalFields, 'Repos'),
      reviewers: getField(goalFields, 'Reviewers'),
      created: getField(goalFields, 'Created'),
    },
    sanity: {
      conclusion: (getField(sanityFields, 'Conclusion') || '').toLowerCase(),
    },
    goalAcs,
    plan: {
      required: requiredGates.includes('plan'),
      summary: getField(planFields, 'Plan Summary'),
      testMatrix: planTestMatrix,
    },
    handoff: {
      currentOwner: getField(handoffFields, 'Current Owner'),
      currentStep: (getField(handoffFields, 'Current Step') || '').toLowerCase(),
      branchStatus: getField(handoffFields, 'Branch Status'),
      doing: getField(handoffFields, 'Doing'),
      blockers: getField(handoffFields, 'Blockers'),
      nextStep: getField(handoffFields, 'Next Step'),
      forbidden: getField(handoffFields, 'Forbidden'),
    },
    requiredGates,
    gateLog,
    latestGateResult,
    passedGates,
    dev: {
      selfTest: getField(devFields, 'Self-Test Command & Result'),
      changedFiles: getField(devFields, 'Changed Files Summary'),
    },
    review: {
      required: requiredGates.includes('pr'),
      reviewer: getField(reviewFields, 'Reviewer / Session'),
      prLink: getField(reviewFields, 'PR Link'),
      findings: getField(reviewFields, 'Findings & Resolution'),
    },
    acResults,
    acSummary,
    retro: {
      releaseDate: getField(retroFields, 'Release Date / Commit'),
      actualEffort: getField(retroFields, 'Actual Effort'),
      wentWell: getField(retroFields, 'What Went Well'),
      lessons: getField(retroFields, 'Lessons to Promote to AGENTS.md'),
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
