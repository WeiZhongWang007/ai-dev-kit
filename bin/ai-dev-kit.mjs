#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { KIT_ROOT } from '../tools/lib/config.mjs';
import { runInit } from '../tools/init.mjs';
import { runNewTask } from '../tools/new-task.mjs';
import { runStatus } from '../tools/status.mjs';
import { runCheck } from '../tools/check.mjs';
import { runCard } from '../tools/card.mjs';
import { runGate } from '../tools/gate.mjs';
import { runUpgradeTier } from '../tools/upgrade-tier.mjs';
import { runDoctor } from '../tools/doctor.mjs';

const pkg = JSON.parse(fs.readFileSync(path.join(KIT_ROOT, 'package.json'), 'utf8'));

function printMainHelp() {
  console.log(`ai-dev-kit v${pkg.version} — Open-source spec-driven AI engineering workflow kit

Usage:
  ai-dev-kit <command> [options]

Commands:
  init       Initialize .ai-kit/ config, repo profile, and AGENTS.md in a project
  new        Create a new task folder (goal.md, progress.md, and plan.md)
  status     Inspect task progress, gates, AC coverage, blockers, and next prompt
  check      Validate task docs, gate order, placeholders, and AC verification
  card          Generate a copy-ready Markdown Gate Review Card
  gate          Record a gate pass/reject in progress.md and advance Handoff Header
  upgrade-tier  Upgrade task tier (small -> medium/large), scaffold plan.md, log change
  doctor        Check Node, Git, config, and AI host environment

Global Options:
  -h, --help      Show help (or run "ai-dev-kit <command> --help")
  -v, --version   Show version
`);
}

const [, , command, ...rest] = process.argv;

if (!command || command === '-h' || command === '--help') {
  printMainHelp();
  process.exit(0);
}

if (command === '-v' || command === '--version') {
  console.log(pkg.version);
  process.exit(0);
}

let exitCode = 0;
switch (command) {
  case 'init':
    exitCode = runInit(rest);
    break;
  case 'new':
    exitCode = runNewTask(rest);
    break;
  case 'status':
    exitCode = runStatus(rest);
    break;
  case 'check':
    exitCode = runCheck(rest);
    break;
  case 'card':
    exitCode = runCard(rest);
    break;
  case 'gate':
    exitCode = runGate(rest);
    break;
  case 'upgrade-tier':
    exitCode = runUpgradeTier(rest);
    break;
  case 'doctor':
    exitCode = runDoctor(rest);
    break;
  default:
    console.error(`❌ Unknown command: "${command}"\n`);
    printMainHelp();
    exitCode = 1;
}

process.exit(exitCode);
