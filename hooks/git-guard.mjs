#!/usr/bin/env node
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../tools/lib/config.mjs';

const isAgy = process.argv.includes('--agy');

function readStdinSync() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function splitShellSegments(command) {
  const segments = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    const next = command[i + 1];

    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && !inSingle) {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }

    if (!inSingle && !inDouble) {
      if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
        if (current.trim()) segments.push(current.trim());
        current = '';
        i++;
        continue;
      }
      if (ch === ';' || ch === '|' || ch === '\n') {
        if (current.trim()) segments.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) segments.push(current.trim());
  return segments;
}

function tokenize(segment) {
  const tokens = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && !inSingle) {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && /\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function getCurrentBranch(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function normalizeBranchRef(ref) {
  return String(ref || '')
    .replace(/^\+/, '')
    .replace(/^refs\/heads\//, '')
    .trim();
}

export function evaluateGitCommand(command, options = {}) {
  const cwd = options.cwd || process.cwd();
  const baseBranches = new Set(options.baseBranches || ['main', 'master', 'release', 'preprod']);
  const forbidPushToBase = options.forbidPushToBase !== false;
  const forbidForcePush = options.forbidForcePush !== false;
  const resolveBranch = options.getCurrentBranch || getCurrentBranch;

  const segments = splitShellSegments(command);
  let effectiveCwd = cwd;

  for (const segment of segments) {
    const tokens = tokenize(segment);
    if (tokens.length === 0) continue;

    // Track simple cd commands within a chained command
    if (tokens[0] === 'cd' && tokens[1] && !tokens[1].startsWith('-')) {
      effectiveCwd = tokens[1].startsWith('/') ? tokens[1] : `${effectiveCwd}/${tokens[1]}`;
      continue;
    }

    // Skip leading env vars (FOO=bar) or wrappers
    let idx = 0;
    while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
      idx++;
    }
    if (tokens[idx] !== 'git') continue;

    idx++;
    let gitCwd = effectiveCwd;
    // Parse git global options before subcommand
    while (idx < tokens.length && tokens[idx].startsWith('-')) {
      const flag = tokens[idx];
      if ((flag === '-C' || flag === '--git-dir' || flag === '--work-tree' || flag === '-c') && tokens[idx + 1]) {
        if (flag === '-C') {
          gitCwd = tokens[idx + 1].startsWith('/') ? tokens[idx + 1] : `${effectiveCwd}/${tokens[idx + 1]}`;
        }
        idx += 2;
      } else {
        idx++;
      }
    }

    const subcommand = tokens[idx];
    const subArgs = tokens.slice(idx + 1);

    if (subcommand === 'push') {
      if (forbidForcePush) {
        const hasForceFlag = subArgs.some(
          (a) =>
            a === '-f' ||
            a === '--force' ||
            a === '--force-with-lease' ||
            a.startsWith('--force-with-lease=') ||
            a === '--force-if-includes' ||
            (/^-[a-zA-Z]+$/.test(a) && a.includes('f'))
        );
        if (hasForceFlag) {
          return {
            blocked: true,
            reason:
              'Blocked by ai-dev-kit git-guard: force push (-f / --force / --force-with-lease) is forbidden. Push a new commit or ask the user to run it manually.',
          };
        }
      }

      if (forbidPushToBase) {
        if (subArgs.includes('--all') || subArgs.includes('--mirror')) {
          return {
            blocked: true,
            reason:
              'Blocked by ai-dev-kit git-guard: "git push --all/--mirror" could push protected base branches. Push a specific feature branch instead.',
          };
        }

        const positionals = [];
        for (let i = 0; i < subArgs.length; i++) {
          const arg = subArgs[i];
          if (arg === '-o' || arg === '--push-option' || arg === '--repo' || arg === '--receive-pack') {
            i++;
            continue;
          }
          if (arg.startsWith('-')) continue;
          positionals.push(arg);
        }

        const isDelete = subArgs.includes('-d') || subArgs.includes('--delete');
        const refspecs = positionals.slice(1);

        if (refspecs.length === 0) {
          const currentBranch = resolveBranch(gitCwd);
          if (currentBranch && baseBranches.has(currentBranch)) {
            return {
              blocked: true,
              reason: `Blocked by ai-dev-kit git-guard: direct push while on protected base branch "${currentBranch}" is forbidden. Switch to a feature branch first.`,
            };
          }
        } else {
          for (const spec of refspecs) {
            if (forbidForcePush && spec.startsWith('+')) {
              return {
                blocked: true,
                reason: `Blocked by ai-dev-kit git-guard: force refspec "${spec}" is forbidden.`,
              };
            }
            const colon = spec.indexOf(':');
            const targetRaw = colon !== -1 ? spec.slice(colon + 1) : spec;
            const target = normalizeBranchRef(targetRaw);

            if (isDelete && baseBranches.has(target)) {
              return {
                blocked: true,
                reason: `Blocked by ai-dev-kit git-guard: deleting protected base branch "${target}" is forbidden.`,
              };
            }
            if (colon !== -1 && spec.startsWith(':') && baseBranches.has(target)) {
              return {
                blocked: true,
                reason: `Blocked by ai-dev-kit git-guard: deleting protected base branch "${target}" via ":${target}" is forbidden.`,
              };
            }
            if (baseBranches.has(target)) {
              return {
                blocked: true,
                reason: `Blocked by ai-dev-kit git-guard: pushing directly to protected base branch "${target}" is forbidden. Open a PR/MR from a feature branch instead.`,
              };
            }
          }
        }
      }
    }

    if (subcommand === 'merge' && forbidPushToBase) {
      const isAbortOrContinue = subArgs.includes('--abort') || subArgs.includes('--continue');
      if (!isAbortOrContinue) {
        const currentBranch = resolveBranch(gitCwd);
        if (currentBranch && baseBranches.has(currentBranch)) {
          return {
            blocked: true,
            reason: `Blocked by ai-dev-kit git-guard: direct local merge onto protected base branch "${currentBranch}" is forbidden. Merge through PR/MR after review.`,
          };
        }
      }
    }
  }

  return { blocked: false, reason: null };
}

function main() {
  const raw = readStdinSync().trim();
  if (!raw) process.exit(0);

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const command =
    payload?.tool_input?.command ||
    payload?.tool_input?.CommandLine ||
    payload?.input?.command ||
    payload?.command ||
    '';

  if (!command || typeof command !== 'string') {
    process.exit(0);
  }

  const cwd = payload?.cwd || payload?.tool_input?.cwd || process.cwd();
  let gitCfg = {};
  try {
    const { config } = loadConfig(cwd);
    gitCfg = config.git || {};
  } catch {
    // Fallback to safe defaults if config is unreadable
  }

  const verdict = evaluateGitCommand(command, {
    cwd,
    baseBranches: gitCfg.baseBranches,
    forbidPushToBase: gitCfg.forbidPushToBase,
    forbidForcePush: gitCfg.forbidForcePush,
  });

  if (!verdict.blocked) {
    process.exit(0);
  }

  if (isAgy) {
    process.stdout.write(
      JSON.stringify({
        decision: 'block',
        reason: verdict.reason,
      }) + '\n'
    );
    process.exit(2);
  }

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: verdict.reason,
      },
    }) + '\n'
  );
  process.exit(0);
}

const isDirectRun =
  process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
