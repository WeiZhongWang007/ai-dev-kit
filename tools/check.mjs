import path from 'node:path';
import { loadConfig, parseCliArgs, resolveTaskDir } from './lib/config.mjs';
import { evaluateTaskChecks, loadTask } from './lib/task.mjs';

export function runCheck(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const stage = String(args.stage || 'auto').toLowerCase();
  const allowedStages = ['auto', 'kickoff', 'plan', 'develop', 'review', 'verify', 'all'];
  if (!allowedStages.includes(stage)) {
    console.error(`❌ Invalid --stage "${stage}". Allowed: ${allowedStages.join(', ')}`);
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
  const result = evaluateTaskChecks(task, stage);

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          id: task.id,
          tier: task.meta.tier,
          inferredStep: task.inferredStep,
          ...result,
        },
        null,
        2
      )
    );
    return result.ok ? 0 : 1;
  }

  console.log(`\n🔍 Checking task "${task.id}" (tier: ${task.meta.tier}, stage: ${result.stage})\n`);

  if (result.errors.length === 0) {
    console.log('  ✅ All hard checks passed.');
  } else {
    console.log(`  ❌ ${result.errors.length} error(s) found:`);
    for (const err of result.errors) {
      console.log(`     - ${err}`);
    }
  }

  if (result.warnings.length > 0) {
    console.log(`\n  ⚠️  ${result.warnings.length} warning(s):`);
    for (const warn of result.warnings) {
      console.log(`     - ${warn}`);
    }
  }

  console.log('');
  return result.ok ? 0 : 1;
}

function printHelp() {
  console.log(`Usage: ai-dev-kit check [task-id-or-path] [options]

Validate task documents, gate sequence, placeholders, and AC verification coverage.

Options:
  --stage <stage>          Validation stage: auto|kickoff|plan|develop|review|verify|all (default: auto)
  --json                   Output structured JSON
  --dir <path>             Project root directory
`);
}
