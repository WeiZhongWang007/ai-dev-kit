import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { evaluateGitCommand } from '../hooks/git-guard.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const HOOK_SCRIPT = path.join(ROOT, 'hooks', 'git-guard.mjs');

function runHook(payload, extraArgs = []) {
  return spawnSync(process.execPath, [HOOK_SCRIPT, ...extraArgs], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
}

test('allows safe git commands on feature branch', () => {
  const res = evaluateGitCommand('git status && git push -u origin feat/login', {
    getCurrentBranch: () => 'feat/login',
  });
  assert.equal(res.blocked, false);
});

test('blocks force push flags and force refspec', () => {
  for (const cmd of [
    'git push --force origin feat/login',
    'git push -f origin feat/login',
    'git push --force-with-lease origin feat/login',
    'git push origin +feat/login',
  ]) {
    const res = evaluateGitCommand(cmd, { getCurrentBranch: () => 'feat/login' });
    assert.equal(res.blocked, true, `expected blocked: ${cmd}`);
    assert.match(res.reason, /force/i);
  }
});

test('blocks pushing directly to protected base branches', () => {
  for (const cmd of [
    'git push origin main',
    'git push -u origin HEAD:main',
    'git push origin refs/heads/release',
    'git push origin :main',
    'git push --delete origin preprod',
    'git push --all',
  ]) {
    const res = evaluateGitCommand(cmd, { getCurrentBranch: () => 'feat/login' });
    assert.equal(res.blocked, true, `expected blocked: ${cmd}`);
  }
});

test('blocks bare git push when HEAD is on protected branch', () => {
  const res = evaluateGitCommand('git push', {
    getCurrentBranch: () => 'main',
  });
  assert.equal(res.blocked, true);
  assert.match(res.reason, /main/);
});

test('blocks direct git merge onto protected base branch', () => {
  const res = evaluateGitCommand('git merge feat/login', {
    getCurrentBranch: () => 'main',
  });
  assert.equal(res.blocked, true);
  assert.match(res.reason, /merge/i);

  const onFeature = evaluateGitCommand('git merge main', {
    getCurrentBranch: () => 'feat/login',
  });
  assert.equal(onFeature.blocked, false);
});

test('CLI stdin protocol outputs Claude/Codex deny JSON on blocked push', () => {
  const proc = runHook({
    tool_input: { command: 'git push --force origin feat/test' },
    cwd: ROOT,
  });
  assert.equal(proc.status, 0);
  const out = JSON.parse(proc.stdout);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /force/i);
});

test('CLI stdin protocol outputs Antigravity --agy block JSON and exit 2', () => {
  const proc = runHook(
    {
      tool_input: { CommandLine: 'git push origin main' },
      cwd: ROOT,
    },
    ['--agy']
  );
  assert.equal(proc.status, 2);
  const out = JSON.parse(proc.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /main/);
});

test('CLI stdin protocol passes safe commands silently with exit 0', () => {
  const proc = runHook({
    tool_input: { command: 'npm test' },
    cwd: ROOT,
  });
  assert.equal(proc.status, 0);
  assert.equal(proc.stdout.trim(), '');
});
