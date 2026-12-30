import fs from 'node:fs';
import path from 'node:path';
import {
  getDefaultOwner,
  getTasksRoot,
  loadConfig,
  parseCliArgs,
  resolveTemplatePath,
  todayIso,
} from './lib/config.mjs';
import { renderTemplate } from './lib/markdown.mjs';

export function runNewTask(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h || args._.length === 0) {
    printHelp();
    return args.help || args.h ? 0 : 1;
  }

  const taskId = String(args._[0]).trim();
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(taskId)) {
    console.error(
      `❌ Invalid task ID "${taskId}". Use 2-64 ASCII letters, numbers, "-" or "_" (must start with letter/number).`
    );
    return 1;
  }

  const title = String(args.title || args.t || '').trim();
  if (!title) {
    console.error('❌ Missing required option: --title "<short task title>"');
    return 1;
  }

  const tier = String(args.tier || 'small').toLowerCase();
  if (!['small', 'medium', 'large'].includes(tier)) {
    console.error(`❌ Invalid --tier "${tier}". Allowed values: small, medium, large.`);
    return 1;
  }

  const workDir = path.resolve(args.dir || process.cwd());
  const { config, projectRoot } = loadConfig(workDir);
  const lang = String(args.lang || config.lang || 'en').toLowerCase() === 'zh' ? 'zh' : 'en';
  const tasksRoot = getTasksRoot(projectRoot, config);
  const taskDir = path.join(tasksRoot, taskId);

  if (fs.existsSync(taskDir) && !args.force) {
    console.error(`❌ Task directory already exists: ${taskDir}`);
    return 1;
  }

  const owner = String(args.owner || getDefaultOwner(projectRoot));
  const branchPattern = config.git?.branchPattern || 'feat/{id}';
  const branch = String(args.branch || branchPattern.replace(/\{id\}/g, taskId));
  const repos = String(args.repos || path.basename(projectRoot));
  const defaultReviewer =
    config.preset === 'team'
      ? lang === 'zh'
        ? '<TODO: 指定评审人>'
        : '<TODO: assign reviewer>'
      : lang === 'zh'
        ? '新会话独立评审'
        : 'Fresh AI session';
  const reviewers = String(args.reviewers || defaultReviewer);
  const date = todayIso();

  const vars = {
    TASK_ID: taskId,
    TITLE: title,
    OWNER: owner,
    TIER: tier,
    BRANCH: branch,
    REPOS: repos,
    REVIEWERS: reviewers,
    DATE: date,
  };

  fs.mkdirSync(taskDir, { recursive: true });

  const createdFiles = [];
  const goalTpl = fs.readFileSync(resolveTemplatePath(path.join('task', 'goal.md'), lang), 'utf8');
  const progressTpl = fs.readFileSync(resolveTemplatePath(path.join('task', 'progress.md'), lang), 'utf8');

  fs.writeFileSync(path.join(taskDir, 'goal.md'), renderTemplate(goalTpl, vars), 'utf8');
  createdFiles.push('goal.md');

  const requiredGates = config.tiers?.[tier]?.gates || ['kickoff', 'verify'];
  if (requiredGates.includes('plan') || args['with-plan']) {
    const planTpl = fs.readFileSync(resolveTemplatePath(path.join('task', 'plan.md'), lang), 'utf8');
    fs.writeFileSync(path.join(taskDir, 'plan.md'), renderTemplate(planTpl, vars), 'utf8');
    createdFiles.push('plan.md');
  }

  fs.writeFileSync(path.join(taskDir, 'progress.md'), renderTemplate(progressTpl, vars), 'utf8');
  createdFiles.push('progress.md');

  const relDir = path.relative(projectRoot, taskDir) || taskDir;
  console.log(`\n✅ Created task "${taskId}" (${tier} tier) at ${relDir}\n`);
  console.log(`  Files:          ${createdFiles.join(', ')}`);
  console.log(`  Branch:         ${branch}`);
  console.log(`  Required Gates: ${requiredGates.join(' -> ')}`);
  console.log('\nNext steps:');
  console.log(`  1. Fill out ${path.join(relDir, 'goal.md')} (Sanity Check + AC-01..AC-xx).`);
  console.log(`  2. Validate: ai-dev-kit check ${taskId} --stage kickoff`);
  console.log(`  3. Generate kickoff card: ai-dev-kit card ${taskId} --gate kickoff\n`);

  return 0;
}

function printHelp() {
  console.log(`Usage: ai-dev-kit new <task-id> --title "<title>" [options]

Scaffold a new task folder (goal.md, progress.md, and plan.md for medium/large tiers).

Options:
  --title, -t <title>      Short descriptive task title (required)
  --tier <small|medium|large> Task tier (default: small)
  --owner <name>           Task owner (default: git user.name)
  --branch <name>          Git branch name (default: from kit.config.json branchPattern)
  --repos <list>           Impacted repo(s) (default: project folder name)
  --reviewers <list>       Reviewer name(s) or "Fresh AI session"
  --with-plan              Also generate plan.md for a small task
  --lang <en|zh>           Override template language (default: from kit.config.json)
  --dir <path>             Project root directory
  --force                  Overwrite existing task directory
`);
}
