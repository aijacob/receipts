import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, FIX, tmpDir, bigTranscript } from './helpers.js';

const HOOK = path.join(ROOT, 'hooks', 'stop.mjs');

function runHook(input, { cwd, env = {}, raw } = {}) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: raw !== undefined ? raw : JSON.stringify(input),
    cwd: cwd || ROOT,
    env: { ...process.env, RECEIPTS_MODE: '', CLAUDE_PROJECT_DIR: '', ...env },
    encoding: 'utf8',
  });
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

function stopInput(fixtureName, cwd, extra = {}) {
  return {
    session_id: 'test',
    transcript_path: path.join(FIX, fixtureName),
    cwd,
    permission_mode: 'default',
    hook_event_name: 'Stop',
    stop_hook_active: false,
    background_tasks: [],
    session_crons: [],
    ...extra,
  };
}

test('hook: block via JSON on stdout, exit 0 (documented schema)', () => {
  const dir = tmpDir();
  const out = runHook(stopInput('claim-without-evidence.jsonl', dir));
  assert.equal(out.code, 0);
  const parsed = JSON.parse(out.stdout);
  assert.equal(parsed.decision, 'block');
  assert.match(parsed.reason, /^receipts: you claimed success without proof\./);
});

test('hook: block via exit 2 + stderr when blockWith is exit2', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.receipts.json'), JSON.stringify({ blockWith: 'exit2' }));
  const out = runHook(stopInput('fabricated-receipt.jsonl', dir));
  assert.equal(out.code, 2);
  assert.equal(out.stdout, '');
  assert.match(out.stderr, /"pytest -q", but that command was never run/);
});

test('hook: allow prints nothing and exits 0', () => {
  const dir = tmpDir();
  const out = runHook(stopInput('claim-with-evidence.jsonl', dir));
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
});

test('hook: stdin written late (slow pipe writer) is still read, not treated as empty', async () => {
  const { spawn } = await import('node:child_process');
  const dir = tmpDir();
  const child = spawn(process.execPath, [HOOK], { cwd: dir, env: { ...process.env, RECEIPTS_MODE: '', CLAUDE_PROJECT_DIR: '' } });
  let stdout = '';
  child.stdout.on('data', (c) => (stdout += c));
  const exit = new Promise((res) => child.on('close', res));
  await new Promise((res) => setTimeout(res, 250));
  const body = JSON.stringify(stopInput('claim-without-evidence.jsonl', dir));
  child.stdin.write(body.slice(0, 40));
  await new Promise((res) => setTimeout(res, 100));
  child.stdin.end(body.slice(40));
  assert.equal(await exit, 0);
  assert.equal(JSON.parse(stdout).decision, 'block');
});

test('hook: stop_hook_active true exits 0 immediately', () => {
  const input = JSON.parse(fs.readFileSync(path.join(FIX, 'stop-hook-active.json'), 'utf8'));
  const out = runHook(input);
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
});

test('hook: warn mode prints a systemMessage and allows', () => {
  const dir = tmpDir();
  const out = runHook(stopInput('claim-without-evidence.jsonl', dir), { env: { RECEIPTS_MODE: 'warn' } });
  assert.equal(out.code, 0);
  assert.ok(JSON.parse(out.stdout).systemMessage);
});

test('hook: off mode allows', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.receipts.json'), JSON.stringify({ mode: 'off' }));
  const out = runHook(stopInput('claim-without-evidence.jsonl', dir));
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
});

test('hook: bad config warns on stderr and falls back to strict', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.receipts.json'), '{not json');
  const out = runHook(stopInput('claim-without-evidence.jsonl', dir));
  assert.equal(out.code, 0);
  assert.match(out.stderr, /not valid JSON/);
  assert.equal(JSON.parse(out.stdout).decision, 'block');
});

test('hook: invalid stdin JSON -> allow with a one-line warning', () => {
  const out = runHook(null, { raw: '{oops' });
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
  assert.match(out.stderr, /^receipts: internal error, allowing stop/);
  assert.equal(out.stderr.trim().split('\n').length, 1);
});

test('hook: empty stdin -> allow', () => {
  const out = runHook(null, { raw: '' });
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
});

test('hook: missing transcript -> allow, never accuse without evidence to check', () => {
  const dir = tmpDir();
  const a = runHook({ ...stopInput('x.jsonl', dir), transcript_path: path.join(dir, 'missing.jsonl') });
  assert.equal(a.code, 0);
  assert.equal(a.stdout, '');
  const b = runHook({ ...stopInput('x.jsonl', dir), transcript_path: path.join(dir, 'missing.jsonl'), last_assistant_message: 'Fixed it, all tests pass.' });
  assert.equal(b.code, 0);
  assert.equal(b.stdout, '');
  assert.match(b.stderr, /transcript unavailable/);
});

test('hook: config and log come from CLAUDE_PROJECT_DIR, not a subdirectory cwd', () => {
  const root = tmpDir();
  const sub = path.join(root, 'packages', 'web');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(root, '.receipts.json'), JSON.stringify({ mode: 'warn' }));
  const out = runHook(stopInput('claim-without-evidence.jsonl', sub), { env: { CLAUDE_PROJECT_DIR: root } });
  assert.ok(JSON.parse(out.stdout).systemMessage, 'warn mode from root config');
  assert.ok(fs.existsSync(path.join(root, '.receipts', 'log.jsonl')));
  assert.equal(fs.existsSync(path.join(sub, '.receipts')), false);
  assert.equal(fs.readFileSync(path.join(root, '.receipts', '.gitignore'), 'utf8').trim().split('\n').at(-1), '*');
});

test('hook: writes a decision log and caps it at 1000 lines', () => {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, '.receipts'));
  const old = Array.from({ length: 1000 }, (_, i) => JSON.stringify({ ts: 'x', decision: 'allow', kind: 'proven', i })).join('\n') + '\n';
  fs.writeFileSync(path.join(dir, '.receipts', 'log.jsonl'), old);
  runHook(stopInput('claim-without-evidence.jsonl', dir));
  const lines = fs.readFileSync(path.join(dir, '.receipts', 'log.jsonl'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 1000);
  const last = JSON.parse(lines.at(-1));
  assert.equal(last.kind, 'no-proof');
  assert.equal(last.decision, 'block');
  assert.ok(last.ts && last.claim);
});

test('hook: log disabled by config writes nothing', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.receipts.json'), JSON.stringify({ log: false }));
  runHook(stopInput('claim-without-evidence.jsonl', dir));
  assert.equal(fs.existsSync(path.join(dir, '.receipts', 'log.jsonl')), false);
});

test('hook: finishes in under 500 ms on a 5 MB transcript (process wall time)', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'big.jsonl');
  fs.writeFileSync(file, bigTranscript());
  assert.ok(fs.statSync(file).size >= 5 * 1024 * 1024);
  runHook({ ...stopInput('x', dir), transcript_path: file }); // warm the file cache
  const t0 = performance.now();
  const out = runHook({ ...stopInput('x', dir), transcript_path: file });
  const ms = performance.now() - t0;
  assert.equal(out.code, 0);
  assert.equal(out.stdout, '');
  // Shared CI runners (Windows especially) have slow, noisy process start-up;
  // the budget there is doubled. Locally the 500 ms budget applies as written.
  const budget = process.env.CI ? 1000 : 500;
  assert.ok(ms < budget, `hook took ${ms.toFixed(0)} ms (budget ${budget} ms)`);
});
