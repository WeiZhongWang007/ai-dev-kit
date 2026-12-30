import fs from 'node:fs';
import path from 'node:path';
import { buildPresetConfig, parseCliArgs, resolveTemplatePath } from './lib/config.mjs';

export function runInit(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const targetDir = path.resolve(args.dir || process.cwd());
  const preset = args.preset === 'team' ? 'team' : 'solo';
  const mode = args.mode === 'records' ? 'records' : 'embedded';
  const lang = String(args.lang || 'en').toLowerCase() === 'zh' ? 'zh' : 'en';
  const docsDir = String(args['docs-dir'] || '.ai-kit');
  const provider = ['github', 'gitlab', 'local'].includes(args.provider) ? args.provider : 'github';
  const force = Boolean(args.force);

  const baseBranches = args['base-branch']
    ? String(args['base-branch'])
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : ['main', 'master', 'release', 'preprod'];

  const config = buildPresetConfig(preset, {
    mode,
    lang,
    docsDir,
    git: {
      provider,
      baseBranches,
      branchPattern: args['branch-pattern'] || 'feat/{id}',
      forbidPushToBase: true,
      forbidForcePush: true,
    },
  });

  const docsRoot = path.resolve(targetDir, docsDir);
  const reposDir = path.join(docsRoot, 'repos');
  const tasksDir = path.join(docsRoot, 'tasks');

  fs.mkdirSync(reposDir, { recursive: true });
  fs.mkdirSync(tasksDir, { recursive: true });

  const results = [];

  const configPath = path.join(docsRoot, 'kit.config.json');
  results.push(writeFileSafe(configPath, JSON.stringify(config, null, 2) + '\n', force));

  const repoProfileTemplate = fs.readFileSync(resolveTemplatePath('repo-profile.md', lang), 'utf8');
  const defaultRepoPath = path.join(reposDir, 'default.md');
  results.push(writeFileSafe(defaultRepoPath, repoProfileTemplate, force));

  const gitkeepPath = path.join(tasksDir, '.gitkeep');
  if (!fs.existsSync(gitkeepPath)) {
    fs.writeFileSync(gitkeepPath, '', 'utf8');
  }

  const agentsTemplate = fs.readFileSync(resolveTemplatePath('AGENTS.md', lang), 'utf8');
  const agentsPath = path.join(targetDir, 'AGENTS.md');
  results.push(writeFileSafe(agentsPath, agentsTemplate, force));

  console.log(`\nai-dev-kit initialized (${preset} preset, ${mode} mode, lang=${lang}) in ${targetDir}\n`);
  for (const r of results) {
    const rel = path.relative(targetDir, r.path) || r.path;
    const icon = r.status === 'created' ? '✅ created' : r.status === 'overwritten' ? '♻️  updated' : '⏭️  skipped (exists)';
    console.log(`  ${icon}  ${rel}`);
  }
  console.log('\nNext steps:');
  console.log(`  1. Fill in ${path.join(docsDir, 'repos', 'default.md')} with your build & test commands.`);
  console.log('  2. Create your first task:');
  console.log('     ai-dev-kit new my-first-task --title "Short task title" --tier small\n');

  return 0;
}

function writeFileSafe(filePath, content, force) {
  const exists = fs.existsSync(filePath);
  if (exists && !force) {
    return { path: filePath, status: 'skipped' };
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return { path: filePath, status: exists ? 'overwritten' : 'created' };
}

function printHelp() {
  console.log(`Usage: ai-dev-kit init [options]

Initialize ai-dev-kit in a project or records repository.

Options:
  --dir <path>             Target directory (default: current directory)
  --preset <solo|team>     Workflow preset (default: solo)
  --mode <embedded|records> Embedded in code repo or standalone records repo (default: embedded)
  --lang <en|zh>           Template language (default: en)
  --docs-dir <dir>         Directory for config, repo profiles, and tasks (default: .ai-kit)
  --provider <github|gitlab|local> Git platform provider (default: github)
  --base-branch <list>     Comma-separated protected base branches (default: main,master,release,preprod)
  --force                  Overwrite existing config/templates
`);
}
