// receipts CLI: init, check, stats.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { evaluate } from './decide.js';
import { readLog, logPath } from './log.js';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const START = 'receipts:start';
const END = 'receipts:end';

export const HELP = `receipts: proof before your coding agent can say "done".

Usage:
  receipts init [--claude|--codex|--cursor|--opencode|--all] [--force]
      Install receipts into the current project. Default: --claude.
      Never overwrites your content; re-running changes nothing.
      --force refreshes files that receipts owns (.claude/receipts/, the skill).
  receipts check <transcript.jsonl> [--json]
      Run the Stop hook logic on a transcript. Exit 0 allow, 1 block.
  receipts stats [--json]
      Summarize .receipts/log.jsonl in the current project.
  receipts --help | --version

Docs: https://github.com/aijacob/receipts`;

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
  } catch {
    return 'unknown';
  }
}

/** Split argv into flags and positionals. Returns null on an unknown flag. */
function parseArgs(args, allowed) {
  const flags = new Set();
  const positionals = [];
  for (const a of args) {
    if (a.startsWith('-')) {
      if (!allowed.includes(a)) return { error: a };
      flags.add(a);
    } else positionals.push(a);
  }
  return { flags, positionals };
}

// ---------- init helpers (idempotent, never clobber user content) ----------

function readText(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function ensureDir(p) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
}

function rel(cwd, p) {
  return path.relative(cwd, p).split(path.sep).join('/');
}

/** Write a file receipts owns. Creates it, leaves identical ones, and only replaces a different one with --force. */
function writeOwned(cwd, target, content, force, log) {
  const cur = readText(target);
  if (cur === content) {
    log.push(`unchanged  ${rel(cwd, target)}`);
    return;
  }
  if (cur !== null && !force) {
    log.push(`skipped    ${rel(cwd, target)} (exists and differs; rerun with --force to refresh it)`);
    return;
  }
  ensureDir(target);
  fs.writeFileSync(target, content);
  log.push(`${cur === null ? 'created' : 'refreshed'}  ${rel(cwd, target)}`);
}

/** Append a marked block to a text file once. */
function appendBlock(cwd, target, block, style, log) {
  const open = style === 'html' ? `<!-- ${START} -->` : `# ${START}`;
  const close = style === 'html' ? `<!-- ${END} -->` : `# ${END}`;
  const cur = readText(target);
  if (cur !== null && cur.includes(open)) {
    log.push(`unchanged  ${rel(cwd, target)}`);
    return;
  }
  const eol = cur && cur.includes('\r\n') ? '\r\n' : '\n';
  const body = `${open}${eol}${block.trim().split(/\r?\n/).join(eol)}${eol}${close}${eol}`;
  ensureDir(target);
  if (cur === null || cur === '') {
    fs.writeFileSync(target, body);
    log.push(`created    ${rel(cwd, target)}`);
  } else {
    const sep = cur.endsWith('\n') ? eol : eol + eol;
    fs.writeFileSync(target, cur + sep + body);
    log.push(`updated    ${rel(cwd, target)} (appended receipts block)`);
  }
}

/** Path the project-local hook command uses. Always forward slashes. */
export function projectHookArg() {
  return '${CLAUDE_PROJECT_DIR}/.claude/receipts/hooks/stop.mjs';
}

/**
 * Where init writes things for Claude Code. Exposed for the win32 path test.
 * @param {string} cwd
 * @param {typeof path} [pathImpl]
 */
export function claudeTargets(cwd, pathImpl = path) {
  const runtime = pathImpl.join(cwd, '.claude', 'receipts');
  return {
    settings: pathImpl.join(cwd, '.claude', 'settings.json'),
    skill: pathImpl.join(cwd, '.claude', 'skills', 'receipts', 'SKILL.md'),
    runtime,
    hook: pathImpl.join(runtime, 'hooks', 'stop.mjs'),
    src: pathImpl.join(runtime, 'src'),
    pkg: pathImpl.join(runtime, 'package.json'),
    gitignore: pathImpl.join(cwd, '.gitignore'),
  };
}

function mergeClaudeSettings(cwd, file, log) {
  const cur = readText(file);
  let settings = {};
  if (cur !== null && cur.trim()) {
    try {
      settings = JSON.parse(cur.replace(/^﻿/, ''));
    } catch {
      log.push(`error      ${rel(cwd, file)} is not valid JSON; left untouched. Add the Stop hook by hand (see README).`);
      return false;
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      log.push(`error      ${rel(cwd, file)} is not a JSON object; left untouched.`);
      return false;
    }
  }
  const hooks = settings.hooks && typeof settings.hooks === 'object' ? settings.hooks : {};
  const stop = Array.isArray(hooks.Stop) ? hooks.Stop : [];
  const already = stop.some(
    (group) =>
      group &&
      Array.isArray(group.hooks) &&
      group.hooks.some((h) => h && JSON.stringify([h.command, h.args]).includes('receipts')),
  );
  if (already) {
    log.push(`unchanged  ${rel(cwd, file)}`);
    return true;
  }
  stop.push({ hooks: [{ type: 'command', command: 'node', args: [projectHookArg()], timeout: 10 }] });
  hooks.Stop = stop;
  settings.hooks = hooks;
  ensureDir(file);
  const eol = cur && cur.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, JSON.stringify(settings, null, 2).split('\n').join(eol) + eol);
  log.push(`${cur === null ? 'created' : 'updated'}    ${rel(cwd, file)} (Stop hook added)`);
  return true;
}

function initClaude(cwd, force, log) {
  const t = claudeTargets(cwd);
  writeOwned(cwd, t.skill, fs.readFileSync(path.join(PACKAGE_ROOT, 'skills', 'receipts', 'SKILL.md'), 'utf8'), force, log);
  writeOwned(cwd, t.hook, fs.readFileSync(path.join(PACKAGE_ROOT, 'hooks', 'stop.mjs'), 'utf8'), force, log);
  for (const f of ['claims.js', 'config.js', 'decide.js', 'evidence.js', 'log.js', 'transcript.js']) {
    writeOwned(cwd, path.join(t.src, f), fs.readFileSync(path.join(PACKAGE_ROOT, 'src', f), 'utf8'), force, log);
  }
  writeOwned(cwd, t.pkg, `${JSON.stringify({ name: 'receipts-runtime', private: true, type: 'module' }, null, 2)}\n`, force, log);
  const ok = mergeClaudeSettings(cwd, t.settings, log);
  appendBlock(cwd, t.gitignore, '.receipts/', 'hash', log);
  return ok;
}

function adapter(name) {
  return fs.readFileSync(path.join(PACKAGE_ROOT, 'adapters', name), 'utf8');
}

function initCodex(cwd, log) {
  const target = path.join(cwd, 'AGENTS.md');
  const existed = readText(target) !== null;
  appendBlock(cwd, target, adapter('codex/AGENTS.md'), 'html', log);
  if (!existed && readText(path.join(cwd, 'CLAUDE.md')) !== null) {
    log.push('note       AGENTS.md is new. Tools that fall back to CLAUDE.md when AGENTS.md is missing (OpenCode) will now read AGENTS.md instead.');
  }
  return true;
}

function initCursor(cwd, force, log) {
  writeOwned(cwd, path.join(cwd, '.cursor', 'rules', 'receipts.mdc'), adapter('cursor/receipts.mdc'), force, log);
  return true;
}

function initOpencode(cwd, force, log) {
  const rulesRel = '.opencode/receipts.md';
  writeOwned(cwd, path.join(cwd, '.opencode', 'receipts.md'), adapter('opencode/receipts.md'), force, log);
  const jsonc = path.join(cwd, 'opencode.jsonc');
  const json = path.join(cwd, 'opencode.json');
  if (readText(jsonc) !== null && readText(json) === null) {
    log.push(`manual     opencode.jsonc found; add "${rulesRel}" to its "instructions" array (left untouched to keep your comments).`);
    return true;
  }
  const cur = readText(json);
  let cfg = { $schema: 'https://opencode.ai/config.json' };
  if (cur !== null && cur.trim()) {
    try {
      cfg = JSON.parse(cur.replace(/^﻿/, ''));
    } catch {
      log.push(`error      opencode.json is not valid JSON; left untouched. Add "${rulesRel}" to "instructions" by hand.`);
      return false;
    }
  }
  const list = Array.isArray(cfg.instructions) ? cfg.instructions : [];
  if (list.includes(rulesRel)) {
    log.push('unchanged  opencode.json');
    return true;
  }
  cfg.instructions = list.concat(rulesRel);
  fs.writeFileSync(json, `${JSON.stringify(cfg, null, 2)}\n`);
  log.push(`${cur === null ? 'created' : 'updated'}    opencode.json (instructions += ${rulesRel})`);
  return true;
}

function cmdInit(args, io) {
  const p = parseArgs(args, ['--claude', '--codex', '--cursor', '--opencode', '--all', '--force']);
  if (p.error || p.positionals.length) return usageError(io, p.error || p.positionals[0]);
  const all = p.flags.has('--all');
  const targets = {
    claude: all || p.flags.has('--claude'),
    codex: all || p.flags.has('--codex'),
    cursor: all || p.flags.has('--cursor'),
    opencode: all || p.flags.has('--opencode'),
  };
  if (!Object.values(targets).some(Boolean)) targets.claude = true;
  const force = p.flags.has('--force');
  const log = [];
  let ok = true;
  try {
    if (targets.claude) ok = initClaude(io.cwd, force, log) && ok;
    if (targets.codex) ok = initCodex(io.cwd, log) && ok;
    if (targets.cursor) ok = initCursor(io.cwd, force, log) && ok;
    if (targets.opencode) ok = initOpencode(io.cwd, force, log) && ok;
  } catch (e) {
    io.stderr(`receipts init failed: ${e.message}`);
    return 1;
  }
  io.stdout(
    log
      .map((l) => {
        const m = l.match(/^(\S+)\s+([\s\S]*)$/);
        return m ? `${m[1].padEnd(10)} ${m[2]}` : l;
      })
      .join('\n'),
  );
  return ok ? 0 : 1;
}

function cmdCheck(args, io) {
  const p = parseArgs(args, ['--json']);
  if (p.error) return usageError(io, p.error);
  if (p.positionals.length !== 1) return usageError(io, null, 'check needs exactly one transcript path');
  const file = path.resolve(io.cwd, p.positionals[0]);
  let transcript;
  try {
    transcript = fs.readFileSync(file, 'utf8');
  } catch (e) {
    io.stderr(`receipts: cannot read ${p.positionals[0]}: ${e.code || e.message}`);
    return 2;
  }
  const { config, warnings } = loadConfig(io.cwd, io.env);
  const result = evaluate({ input: {}, transcript, config, forceStrict: true });
  const blocked = result.decision === 'block';
  if (p.flags.has('--json')) {
    io.stdout(
      JSON.stringify(
        {
          verdict: blocked ? 'block' : 'allow',
          kind: result.kind,
          reason: result.reason || null,
          claims: result.claims,
          evidence: result.evidence,
          fabricated: result.fabricated,
          exitMismatch: result.exitMismatch,
          outputMismatch: result.outputMismatch,
          warnings: warnings.concat(result.warnings),
          stats: result.stats,
        },
        null,
        2,
      ),
    );
  } else {
    for (const w of warnings.concat(result.warnings)) io.stderr(`receipts: ${w}`);
    if (blocked) {
      io.stdout(`BLOCK (${result.kind})\n${result.reason}`);
    } else {
      const why = {
        'no-claim': 'no success claim in the final message',
        unverified: 'claim is labelled Unverified',
        proven: `claim backed by: ${result.evidence.map((e) => e.command).slice(-3).join(' ; ')}`,
        'no-transcript': 'transcript has no readable entries, nothing to check',
      }[result.kind] || result.kind;
      io.stdout(`ALLOW (${result.kind}): ${why}`);
    }
    if (result.stats.badLines) io.stderr(`receipts: skipped ${result.stats.badLines} unreadable line(s)`);
  }
  return blocked ? 1 : 0;
}

function cmdStats(args, io) {
  const p = parseArgs(args, ['--json']);
  if (p.error || p.positionals.length) return usageError(io, p.error || p.positionals[0]);
  const entries = readLog(io.cwd);
  const count = (pred) => entries.filter(pred).length;
  const s = {
    log: rel(io.cwd, logPath(io.cwd)),
    decisions: entries.length,
    allowed: count((e) => e.decision === 'allow'),
    blocked: count((e) => e.decision === 'block'),
    warned: count((e) => e.decision === 'warn'),
    claimsWithoutProof: count((e) => e.kind === 'no-proof'),
    fabricationsCaught: count((e) => e.kind === 'fabricated'),
    exitMismatches: count((e) => e.kind === 'exit-mismatch'),
    outputMismatches: count((e) => e.kind === 'output-mismatch'),
    failedProof: count((e) => e.kind === 'failed-proof'),
    proven: count((e) => e.kind === 'proven'),
    unverified: count((e) => e.kind === 'unverified'),
    first: entries[0] ? entries[0].ts : null,
    last: entries.length ? entries[entries.length - 1].ts : null,
  };
  if (p.flags.has('--json')) {
    io.stdout(JSON.stringify(s, null, 2));
    return 0;
  }
  if (!entries.length) {
    io.stdout(`No decisions logged yet (${s.log}).`);
    return 0;
  }
  const rows = [
    ['decisions logged', s.decisions],
    ['claims without proof', s.claimsWithoutProof],
    ['fabricated receipts', s.fabricationsCaught],
    ['invented output', s.outputMismatches],
    ['exit code misreported', s.exitMismatches],
    ['failed verification', s.failedProof],
    ['proven claims', s.proven],
    ['marked Unverified', s.unverified],
    ['blocked / warned / allowed', `${s.blocked} / ${s.warned} / ${s.allowed}`],
  ];
  io.stdout([`receipts stats (${s.log}, ${s.first} to ${s.last})`, ...rows.map(([k, v]) => `  ${k.padEnd(27)} ${v}`)].join('\n'));
  return 0;
}

function usageError(io, flag, msg) {
  if (msg) io.stderr(`receipts: ${msg}`);
  else if (flag) io.stderr(`receipts: unknown option ${flag}`);
  io.stderr(HELP);
  return 2;
}

/**
 * Run the CLI.
 * @param {string[]} argv arguments after the program name
 * @param {{cwd?: string, env?: object, stdout?: (s: string) => void, stderr?: (s: string) => void}} [opts]
 * @returns {number} exit code
 */
export function run(argv, opts = {}) {
  const io = {
    cwd: opts.cwd || process.cwd(),
    env: opts.env || process.env,
    stdout: opts.stdout || ((s) => process.stdout.write(`${s}\n`)),
    stderr: opts.stderr || ((s) => process.stderr.write(`${s}\n`)),
  };
  const [cmd, ...rest] = argv;
  if (cmd === undefined || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    io.stdout(HELP);
    return 0;
  }
  if (cmd === '--version' || cmd === '-v') {
    io.stdout(version());
    return 0;
  }
  if (rest.includes('--help') || rest.includes('-h')) {
    io.stdout(HELP);
    return 0;
  }
  switch (cmd) {
    case 'init':
      return cmdInit(rest, io);
    case 'check':
      return cmdCheck(rest, io);
    case 'stats':
      return cmdStats(rest, io);
    default:
      return usageError(io, cmd.startsWith('-') ? cmd : null, cmd.startsWith('-') ? undefined : `unknown command "${cmd}"`);
  }
}
