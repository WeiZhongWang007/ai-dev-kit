import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getGitInfo, KIT_ROOT, loadConfig, parseCliArgs } from './lib/config.mjs';

export function runDoctor(argv) {
  const args = parseCliArgs(argv);
  if (args.help || args.h) {
    printHelp();
    return 0;
  }

  const workDir = path.resolve(args.dir || process.cwd());
  const checks = [];

  // 1. Node version
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  checks.push({
    name: 'Node.js',
    status: nodeMajor >= 18 ? 'ok' : 'fail',
    detail: `v${process.versions.node} (requires >= 18)`,
  });

  // 2. Git CLI
  const gitVer = tryCmd('git', ['--version']);
  const gitInfo = getGitInfo(workDir);
  checks.push({
    name: 'Git',
    status: gitVer ? 'ok' : 'fail',
    detail: gitVer
      ? `${gitVer}${gitInfo.isGitRepo ? ` (branch: ${gitInfo.branch}@${gitInfo.commit})` : ' (not inside a git repo)'}`
      : 'git not found in PATH',
  });

  // 3. Optional gh / glab CLIs
  const ghVer = tryCmd('gh', ['--version'])?.split('\n')[0];
  const glabVer = tryCmd('glab', ['--version'])?.split('\n')[0];
  checks.push({
    name: 'PR CLI (optional)',
    status: ghVer || glabVer ? 'ok' : 'info',
    detail: [ghVer, glabVer].filter(Boolean).join(' | ') || 'neither gh nor glab installed (optional)',
  });

  // 4. Project config & AGENTS.md
  let configInfo = null;
  let configErr = null;
  try {
    configInfo = loadConfig(workDir);
  } catch (err) {
    configErr = err.message;
  }

  if (configErr) {
    checks.push({
      name: 'kit.config.json',
      status: 'fail',
      detail: `Invalid JSON: ${configErr}`,
    });
  } else if (configInfo?.configPath) {
    checks.push({
      name: 'kit.config.json',
      status: 'ok',
      detail: `${path.relative(workDir, configInfo.configPath) || configInfo.configPath} (preset: ${configInfo.config.preset}, mode: ${configInfo.config.mode})`,
    });
  } else {
    checks.push({
      name: 'kit.config.json',
      status: 'warn',
      detail: 'Not initialized in this workspace. Run "ai-dev-kit init".',
    });
  }

  const projectRoot = configInfo?.projectRoot || workDir;
  const agentsPath = path.join(projectRoot, 'AGENTS.md');
  checks.push({
    name: 'AGENTS.md',
    status: fs.existsSync(agentsPath) ? 'ok' : 'warn',
    detail: fs.existsSync(agentsPath) ? 'Found at project root' : 'Missing (created by "ai-dev-kit init")',
  });

  // 5. Agent host detection
  const home = os.homedir();
  const hosts = [
    { name: 'Claude Code', dir: path.join(home, '.claude') },
    { name: 'Codex CLI', dir: path.join(home, '.codex') },
    { name: 'Antigravity CLI', bin: tryCmd('agy', ['--version']) },
  ];
  const detected = hosts
    .filter((h) => (h.dir ? fs.existsSync(h.dir) : Boolean(h.bin)))
    .map((h) => h.name);

  checks.push({
    name: 'Detected AI Hosts',
    status: detected.length > 0 ? 'ok' : 'info',
    detail: detected.length > 0 ? detected.join(', ') : 'None detected (CLI still works standalone)',
  });

  checks.push({
    name: 'Kit Root',
    status: 'ok',
    detail: KIT_ROOT,
  });

  const hasFail = checks.some((c) => c.status === 'fail');

  if (args.json) {
    console.log(JSON.stringify({ ok: !hasFail, checks }, null, 2));
    return hasFail ? 1 : 0;
  }

  console.log('\n🩺 ai-dev-kit doctor\n');
  for (const c of checks) {
    const icon = c.status === 'ok' ? '✅' : c.status === 'warn' ? '⚠️ ' : c.status === 'fail' ? '❌' : 'ℹ️ ';
    console.log(`  ${icon} ${c.name.padEnd(18)} ${c.detail}`);
  }
  console.log('');
  return hasFail ? 1 : 0;
}

function tryCmd(bin, cmdArgs) {
  try {
    return execFileSync(bin, cmdArgs, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function printHelp() {
  console.log(`Usage: ai-dev-kit doctor [options]

Check runtime prerequisites, workspace configuration, and AI host environments.

Options:
  --dir <path>             Project root directory
  --json                   Output structured JSON
`);
}
