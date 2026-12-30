import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KIT_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

export const PRESETS = {
  solo: {
    preset: 'solo',
    tiers: {
      small: { label: 'Small', maxDays: 1, gates: ['kickoff', 'verify'] },
      medium: { label: 'Medium', maxDays: 5, gates: ['kickoff', 'plan', 'pr', 'verify'] },
      large: { label: 'Large', gates: ['kickoff', 'plan', 'pr', 'verify', 'preprod'] },
    },
    review: {
      requireFreshSession: true,
      differentModelRecommended: true,
      requireExternalReviewer: false,
    },
  },
  team: {
    preset: 'team',
    tiers: {
      small: { label: 'Small', maxDays: 1, gates: ['kickoff', 'pr', 'verify'] },
      medium: { label: 'Medium', maxDays: 5, gates: ['kickoff', 'plan', 'pr', 'verify'] },
      large: { label: 'Large', gates: ['kickoff', 'plan', 'pr', 'verify', 'preprod'] },
    },
    review: {
      requireFreshSession: true,
      differentModelRecommended: true,
      requireExternalReviewer: true,
    },
  },
};

export const DEFAULT_CONFIG = {
  version: '0.3.0',
  preset: 'solo',
  mode: 'embedded',
  lang: 'en',
  docsDir: '.ai-kit',
  repos: {},
  git: {
    provider: 'github',
    baseBranches: ['main', 'master', 'release', 'preprod'],
    branchPattern: 'feat/{id}',
    forbidPushToBase: true,
    forbidForcePush: true,
  },
  tiers: PRESETS.solo.tiers,
  review: PRESETS.solo.review,
};

export const KNOWN_GATES = ['kickoff', 'plan', 'pr', 'verify', 'preprod'];

export function buildPresetConfig(presetName = 'solo', overrides = {}) {
  const preset = PRESETS[presetName] || PRESETS.solo;
  return deepMerge(DEFAULT_CONFIG, {
    ...preset,
    ...overrides,
  });
}

export function deepMerge(base, override) {
  if (!override || typeof override !== 'object') return structuredClone(base);
  const result = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === 'object' &&
      !Array.isArray(result[key])
    ) {
      result[key] = deepMerge(result[key], value);
    } else if (value !== undefined) {
      result[key] = Array.isArray(value) ? [...value] : value;
    }
  }
  return result;
}

export function findProjectRoot(startDir = process.cwd()) {
  let current = path.resolve(startDir);
  let gitFallback = null;

  while (true) {
    const embeddedCfg = path.join(current, '.ai-kit', 'kit.config.json');
    const rootCfg = path.join(current, 'kit.config.json');
    if (fs.existsSync(embeddedCfg) || fs.existsSync(rootCfg)) {
      return current;
    }
    if (!gitFallback && fs.existsSync(path.join(current, '.git'))) {
      gitFallback = current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return gitFallback || path.resolve(startDir);
}

export function loadConfig(startDir = process.cwd()) {
  const projectRoot = findProjectRoot(startDir);
  const candidates = [
    path.join(projectRoot, '.ai-kit', 'kit.config.json'),
    path.join(projectRoot, 'kit.config.json'),
  ];

  let configPath = null;
  let userConfig = {};

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      configPath = candidate;
      const raw = fs.readFileSync(candidate, 'utf8');
      userConfig = JSON.parse(raw);
      break;
    }
  }

  const presetBase = buildPresetConfig(userConfig.preset || 'solo');
  const config = deepMerge(presetBase, userConfig);
  return { config, configPath, projectRoot };
}

export function getDocsRoot(projectRoot, config) {
  return path.resolve(projectRoot, config.docsDir || '.ai-kit');
}

export function resolveTemplatePath(relPath, lang = 'en') {
  const normalizedLang = String(lang || 'en').toLowerCase();
  if (normalizedLang === 'zh') {
    const zhPath = path.join(KIT_ROOT, 'templates', 'zh', relPath);
    if (fs.existsSync(zhPath)) return zhPath;
  }
  return path.join(KIT_ROOT, 'templates', relPath);
}

export function getTasksRoot(projectRoot, config) {
  return path.join(getDocsRoot(projectRoot, config), 'tasks');
}

export function listTaskDirs(projectRoot, config) {
  const tasksRoot = getTasksRoot(projectRoot, config);
  if (!fs.existsSync(tasksRoot)) return [];

  const entries = fs.readdirSync(tasksRoot, { withFileTypes: true });
  const dirs = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const full = path.join(tasksRoot, entry.name);
    if (fs.existsSync(path.join(full, 'goal.md')) || fs.existsSync(path.join(full, 'progress.md'))) {
      dirs.push({ id: entry.name, dir: full });
    }
  }
  return dirs.sort((a, b) => a.id.localeCompare(b.id));
}

export function getGitInfo(cwd = process.cwd()) {
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return { isGitRepo: true, branch, commit };
  } catch {
    return { isGitRepo: false, branch: null, commit: null };
  }
}

export function getRepoGitStatus(repoDir) {
  const resolved = path.resolve(repoDir);
  if (!fs.existsSync(resolved)) {
    return { path: resolved, exists: false, isGitRepo: false, branch: null, commit: null, dirtyCount: 0 };
  }
  const info = getGitInfo(resolved);
  if (!info.isGitRepo) {
    return { path: resolved, exists: true, isGitRepo: false, branch: null, commit: null, dirtyCount: 0 };
  }
  let dirtyCount = 0;
  try {
    const porcelain = execFileSync('git', ['status', '--porcelain'], {
      cwd: resolved,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    dirtyCount = porcelain ? porcelain.split(/\r?\n/).filter(Boolean).length : 0;
  } catch {
    dirtyCount = 0;
  }
  return {
    path: resolved,
    exists: true,
    isGitRepo: true,
    branch: info.branch,
    commit: info.commit,
    dirtyCount,
  };
}

export function resolveTaskRepos(projectRoot, config, reposField) {
  const configured = config?.repos && typeof config.repos === 'object' ? config.repos : {};
  const rawNames = String(reposField || '')
    .split(/[,，、\s]+/)
    .map((s) => s.trim().replace(/^`|`$/g, ''))
    .filter((s) => s && !/^<.*>$/.test(s) && !/^(none|n\/a|无)$/i.test(s));

  const seen = new Set();
  const names = [];
  for (const name of rawNames) {
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }

  if (names.length === 0) {
    for (const key of Object.keys(configured)) {
      if (!seen.has(key)) {
        seen.add(key);
        names.push(key);
      }
    }
  }

  const results = [];
  for (const name of names) {
    let targetPath = null;
    if (configured[name]) {
      targetPath = path.resolve(projectRoot, configured[name]);
    } else if (name === path.basename(projectRoot) || name === '.' || name === 'default') {
      targetPath = projectRoot;
    } else {
      const sibling = path.resolve(projectRoot, '..', name);
      const child = path.resolve(projectRoot, name);
      if (fs.existsSync(child)) {
        targetPath = child;
      } else if (fs.existsSync(sibling)) {
        targetPath = sibling;
      } else {
        targetPath = sibling;
      }
    }
    const status = getRepoGitStatus(targetPath);
    results.push({
      name,
      relPath: path.relative(projectRoot, targetPath) || '.',
      ...status,
    });
  }

  return results;
}

export function getDefaultOwner(cwd = process.cwd()) {
  try {
    const name = execFileSync('git', ['config', 'user.name'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (name) return name;
  } catch {
    // ignore
  }
  return process.env.USER || process.env.USERNAME || 'owner';
}

export function resolveTaskDir(projectRoot, config, taskArg, cwd = process.cwd()) {
  if (taskArg) {
    const asPath = path.resolve(cwd, taskArg);
    if (fs.existsSync(asPath) && fs.statSync(asPath).isDirectory()) {
      return { dir: asPath, id: path.basename(asPath), resolvedBy: 'path' };
    }
    const byId = path.join(getTasksRoot(projectRoot, config), taskArg);
    if (fs.existsSync(byId) && fs.statSync(byId).isDirectory()) {
      return { dir: byId, id: taskArg, resolvedBy: 'id' };
    }
    throw new Error(`Task not found: "${taskArg}". Checked "${asPath}" and "${byId}".`);
  }

  const tasks = listTaskDirs(projectRoot, config);
  if (tasks.length === 0) {
    throw new Error(
      `No tasks found under ${getTasksRoot(projectRoot, config)}. Run "ai-dev-kit new <task-id> --title \\"...\\"" first.`
    );
  }

  const git = getGitInfo(cwd);
  if (git.branch && git.branch !== 'HEAD') {
    const branchTail = git.branch.split('/').pop();
    const matched = tasks.find(
      (t) =>
        t.id === git.branch ||
        t.id === branchTail ||
        git.branch.endsWith(`/${t.id}`) ||
        git.branch.endsWith(`-${t.id}`)
    );
    if (matched) {
      return { dir: matched.dir, id: matched.id, resolvedBy: `branch:${git.branch}` };
    }
  }

  if (tasks.length === 1) {
    return { dir: tasks[0].dir, id: tasks[0].id, resolvedBy: 'only-task' };
  }

  const ids = tasks.map((t) => t.id).join(', ');
  throw new Error(
    `Multiple tasks found (${ids}) and current branch "${git.branch || 'none'}" did not match any task ID. Pass a task ID explicitly or use --all.`
  );
}

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseCliArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      args._.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        const key = token.slice(2, eq);
        args[key] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          args[key] = next;
          i++;
        } else {
          args[key] = true;
        }
      }
    } else if (token.startsWith('-') && token.length === 2) {
      const key = token.slice(1);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}
