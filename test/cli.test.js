import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../src/cli.js';
import { ROOT, FIX, tmpDir } from './helpers.js';

function cli(argv, cwd = tmpDir()) {
  const out = [];
  const err = [];
  const code = run(argv, { cwd, env: {}, stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
  return { code, stdout: out.join('\n'), stderr: err.join('\n'), cwd };
}

function snapshot(dir) {
  const files = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files[path.relative(dir, p)] = fs.readFileSync(p, 'utf8');
    }
  };
  walk(dir);
  return files;
}

test('init --all twice: second run changes nothing', () => {
  const dir = tmpDir();
  const first = cli(['init', '--all'], dir);
  assert.equal(first.code, 0, first.stderr);
  const a = snapshot(dir);
  const second = cli(['init', '--all'], dir);
  assert.equal(second.code, 0);
  assert.deepEqual(snapshot(dir), a);
  assert.ok(second.stdout.split('\n').every((l) => l.startsWith('unchanged') || l.startsWith('note')), second.stdout);
  for (const f of [
    '.claude/settings.json',
    '.claude/skills/receipts/SKILL.md',
    '.claude/receipts/hooks/stop.mjs',
    '.claude/receipts/src/decide.js',
    '.claude/receipts/package.json',
    'AGENTS.md',
    '.cursor/rules/receipts.mdc',
    '.opencode/receipts.md',
    'opencode.json',
    '.gitignore',
  ]) {
    assert.ok(a[path.normalize(f)] !== undefined, `missing ${f}`);
  }
});

test('init preserves existing content and appends with markers', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# My rules\r\n\r\nUse tabs.\r\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n');
  fs.mkdirSync(path.join(dir, '.claude'));
  const settings = { permissions: { allow: ['Bash(npm test)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo bye' }] }] } };
  fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify(settings, null, 2));
  fs.writeFileSync(path.join(dir, 'opencode.json'), JSON.stringify({ model: 'x', instructions: ['CONTRIBUTING.md'] }));

  assert.equal(cli(['init', '--all'], dir).code, 0);
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  assert.ok(agents.startsWith('# My rules\r\n\r\nUse tabs.\r\n'));
  assert.ok(agents.includes('<!-- receipts:start -->\r\n'), 'keeps CRLF');
  const gi = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
  assert.ok(gi.startsWith('node_modules/\n') && gi.includes('.receipts/'));
  const s = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
  assert.deepEqual(s.permissions, settings.permissions);
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(s.hooks.Stop[0].hooks[0].command, 'echo bye');
  assert.deepEqual(s.hooks.Stop[1].hooks[0], {
    type: 'command',
    command: 'node',
    args: ['${CLAUDE_PROJECT_DIR}/.claude/receipts/hooks/stop.mjs'],
    timeout: 10,
  });
  const oc = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'));
  assert.deepEqual(oc.instructions, ['CONTRIBUTING.md', '.opencode/receipts.md']);
  assert.equal(oc.model, 'x');
});

test('init leaves invalid settings.json untouched and exits 1', () => {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), '{ broken');
  const r = cli(['init', '--claude'], dir);
  assert.equal(r.code, 1);
  assert.equal(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'), '{ broken');
});

test('init does not overwrite a modified owned file without --force', () => {
  const dir = tmpDir();
  cli(['init', '--cursor'], dir);
  const f = path.join(dir, '.cursor', 'rules', 'receipts.mdc');
  fs.writeFileSync(f, 'my edits');
  assert.match(cli(['init', '--cursor'], dir).stdout, /skipped/);
  assert.equal(fs.readFileSync(f, 'utf8'), 'my edits');
  assert.match(cli(['init', '--cursor', '--force'], dir).stdout, /refreshed/);
  assert.notEqual(fs.readFileSync(f, 'utf8'), 'my edits');
});

test('installed project-local hook actually runs and blocks', () => {
  const dir = tmpDir();
  cli(['init', '--claude'], dir);
  const hook = path.join(dir, '.claude', 'receipts', 'hooks', 'stop.mjs');
  const input = { transcript_path: path.join(FIX, 'claim-without-evidence.jsonl'), cwd: dir, hook_event_name: 'Stop', stop_hook_active: false };
  const res = spawnSync(process.execPath, [hook], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, RECEIPTS_MODE: '', CLAUDE_PROJECT_DIR: '' } });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).decision, 'block');
});

test('check: exit 0 on allow, 1 on block, --json output', () => {
  assert.equal(cli(['check', path.join(FIX, 'claim-with-evidence.jsonl')]).code, 0);
  const b = cli(['check', path.join(FIX, 'claim-without-evidence.jsonl')]);
  assert.equal(b.code, 1);
  assert.match(b.stdout, /^BLOCK \(no-proof\)/);
  const j = cli(['check', path.join(FIX, 'fabricated-receipt.jsonl'), '--json']);
  assert.equal(j.code, 1);
  const parsed = JSON.parse(j.stdout);
  assert.equal(parsed.verdict, 'block');
  assert.equal(parsed.kind, 'fabricated');
});

test('check: missing file exits 2', () => {
  assert.equal(cli(['check', 'nope.jsonl']).code, 2);
});

test('stats summarizes the log', () => {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, '.receipts'));
  const lines = [
    { ts: '2026-12-01T00:00:00Z', decision: 'block', kind: 'no-proof' },
    { ts: '2026-12-02T00:00:00Z', decision: 'block', kind: 'fabricated' },
    { ts: '2026-12-03T00:00:00Z', decision: 'allow', kind: 'proven' },
  ];
  fs.writeFileSync(path.join(dir, '.receipts', 'log.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\nnot json\n');
  const r = cli(['stats', '--json'], dir);
  assert.equal(r.code, 0);
  const s = JSON.parse(r.stdout);
  assert.equal(s.decisions, 3);
  assert.equal(s.claimsWithoutProof, 1);
  assert.equal(s.fabricationsCaught, 1);
  assert.equal(s.proven, 1);
  assert.match(cli(['stats'], dir).stdout, /fabricated receipts\s+1/);
  assert.match(cli(['stats']).stdout, /No decisions logged yet/);
});

test('help, version, unknown flags and commands', () => {
  assert.equal(cli(['--help']).code, 0);
  assert.equal(cli([]).code, 0);
  const v = cli(['--version']);
  assert.equal(v.stdout, JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
  const bad = cli(['--bogus']);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /Usage:/);
  assert.equal(cli(['init', '--nope']).code, 2);
  assert.equal(cli(['check', 'a', '--nope']).code, 2);
  assert.equal(cli(['frobnicate']).code, 2);
});

test('bin/receipts.js runs as a real process', () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'receipts.js'), '--version'], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.match(res.stdout.trim(), /^\d+\.\d+\.\d+$/);
});
