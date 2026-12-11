import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, hookOutput, NO_PROOF_REASON } from '../src/decide.js';
import { readTurn, isGenuineUser } from '../src/transcript.js';
import { fixture, STRICT, transcript, u, t, r, a, bigTranscript } from './helpers.js';

const run = (name, extra = {}) => evaluate({ transcript: fixture(name), config: STRICT, ...extra });

test('fixture: claim with evidence -> allow (proven)', () => {
  const res = run('claim-with-evidence.jsonl');
  assert.equal(res.decision, 'allow');
  assert.equal(res.kind, 'proven');
  assert.ok(res.evidence.some((e) => e.command === 'npm test -- paginate'));
});

test('fixture: claim without evidence -> block with the documented reason', () => {
  const res = run('claim-without-evidence.jsonl');
  assert.equal(res.decision, 'block');
  assert.equal(res.kind, 'no-proof');
  assert.ok(res.reason.startsWith(NO_PROOF_REASON));
});

test('fixture: fabricated receipt -> block naming the command that never ran', () => {
  const res = run('fabricated-receipt.jsonl');
  assert.equal(res.decision, 'block');
  assert.equal(res.kind, 'fabricated');
  assert.match(res.reason, /"pytest -q"/);
  assert.match(res.reason, /never run/);
});

test('fixture: receipt says exit 0 but the command failed -> block', () => {
  const res = run('exit-mismatch.jsonl');
  assert.equal(res.kind, 'exit-mismatch');
  assert.match(res.reason, /exit 1/);
});

test('fixture: last verification failed -> block', () => {
  const res = run('failed-proof.jsonl');
  assert.equal(res.kind, 'failed-proof');
  assert.match(res.reason, /pytest/);
});

test('fixture: Unverified label -> allow', () => {
  const res = run('unverified.jsonl');
  assert.equal(res.decision, 'allow');
  assert.equal(res.kind, 'unverified');
});

test('fixture: no claim -> allow', () => {
  assert.equal(run('no-claim.jsonl').kind, 'no-claim');
});

test('fixture: evidence from a previous turn does not count', () => {
  const res = run('evidence-in-previous-turn.jsonl');
  assert.equal(res.kind, 'no-proof');
});

test('fixture: a command that was denied and never ran is not evidence', () => {
  assert.equal(run('denied-command.jsonl').kind, 'no-proof');
});

test('fixture: empty transcript -> allow', () => {
  const res = run('empty.jsonl');
  assert.equal(res.decision, 'allow');
});

test('fixture: corrupted JSONL lines are skipped, not fatal', () => {
  const res = run('corrupted.jsonl');
  assert.equal(res.decision, 'allow');
  assert.equal(res.kind, 'proven');
  assert.equal(res.stats.badLines, 3);
});

test('fixture: CRLF transcript and PowerShell tool', () => {
  const res = run('crlf.jsonl');
  assert.equal(res.kind, 'proven');
});

test('stop_hook_active true -> allow without reading anything', () => {
  const res = evaluate({ input: { stop_hook_active: true }, transcript: fixture('claim-without-evidence.jsonl'), config: STRICT });
  assert.equal(res.decision, 'allow');
  assert.equal(res.kind, 'stop-hook-active');
});

test('last_assistant_message is preferred over the transcript text', () => {
  const res = evaluate({
    input: { last_assistant_message: 'All tests pass.' },
    transcript: fixture('no-claim.jsonl'),
    config: STRICT,
  });
  assert.equal(res.kind, 'no-proof');
  assert.equal(res.stats.textSource, 'last_assistant_message');
});

test('warn mode turns a block into a warning; off mode allows', () => {
  const warn = evaluate({ transcript: fixture('claim-without-evidence.jsonl'), config: { ...STRICT, mode: 'warn' } });
  assert.equal(warn.decision, 'warn');
  const off = evaluate({ transcript: fixture('claim-without-evidence.jsonl'), config: { ...STRICT, mode: 'off' } });
  assert.equal(off.decision, 'allow');
  assert.equal(off.kind, 'off');
  const forced = evaluate({ transcript: fixture('claim-without-evidence.jsonl'), config: { ...STRICT, mode: 'off' }, forceStrict: true });
  assert.equal(forced.decision, 'block');
});

test('a receipt for a non-pattern command counts as evidence', () => {
  const tr = transcript([
    u('check it'),
    t('1', 'Bash', { command: './scripts/smoke.sh --env local' }),
    r('1', 'smoke: 5/5 ok'),
    a('It works now.\n\nReceipt: run | ./scripts/smoke.sh --env local | exit 0\nsmoke: 5/5 ok'),
  ]);
  assert.equal(evaluate({ transcript: tr, config: STRICT }).kind, 'proven');
});

test('a receipt citing part of a compound command matches', () => {
  const tr = transcript([u('go'), t('1', 'Bash', { command: 'cd web && pnpm test' }), r('1', 'ok'), a('Tests pass.\n\nReceipt: test | pnpm test | exit 0\nok')]);
  assert.equal(evaluate({ transcript: tr, config: STRICT }).kind, 'proven');
});

test('receipt command must match on whole tokens, not substrings', () => {
  const tr = transcript([u('go'), t('1', 'Bash', { command: 'npm test-e2e' }), r('1', 'ok'), a('Tests pass.\n\nReceipt: test | npm test | exit 0\nok')]);
  assert.equal(evaluate({ transcript: tr, config: STRICT }).kind, 'fabricated');
});

test('screenshot tool counts as UI evidence', () => {
  const tr = transcript([
    u('fix the button'),
    t('1', 'mcp__playwright__browser_take_screenshot', { filename: 'after.png' }),
    r('1', [{ type: 'text', text: 'Took the screenshot' }]),
    a('The button now renders correctly.'),
  ]);
  assert.equal(evaluate({ transcript: tr, config: STRICT }).kind, 'proven');
});

test('extra verifyPatterns from config are honoured; invalid ones warn', () => {
  const tr = transcript([u('go'), t('1', 'Bash', { command: 'just verify' }), r('1', 'ok'), a('Everything works.')]);
  const cfg = { ...STRICT, verifyPatterns: ['^just\\s+verify\\b', '(['] };
  const res = evaluate({ transcript: tr, config: cfg });
  assert.equal(res.kind, 'proven');
  assert.equal(res.warnings.length, 1);
});

test('later success after an earlier failure is accepted', () => {
  const tr = transcript([
    u('fix'),
    t('1', 'Bash', { command: 'npm test' }),
    r('1', 'Exit code 1\n1 failed', true),
    t('2', 'Bash', { command: 'npm test' }),
    r('2', '2 passed'),
    a('All tests pass.\n\nReceipt: test | npm test | exit 0\n2 passed'),
  ]);
  assert.equal(evaluate({ transcript: tr, config: STRICT }).kind, 'proven');
});

test('genuine user detection ignores tool results and meta reminders', () => {
  assert.equal(isGenuineUser(u('hi')), true);
  assert.equal(isGenuineUser(r('1', 'x')), false);
  assert.equal(isGenuineUser({ ...u('<system-reminder>x</system-reminder>'), isMeta: true }), false);
  assert.equal(isGenuineUser({ type: 'user' }), false);
  assert.equal(isGenuineUser(null), false);
});

test('readTurn on garbage never throws', () => {
  for (const v of ['', '\n\n', 'null\n', '[]\n{}\n', '{"type":"user"}\n', '{"type":"assistant","message":null}\n', 42, undefined]) {
    assert.doesNotThrow(() => readTurn(v));
  }
});

test('hookOutput: json block path matches the documented schema', () => {
  const res = run('claim-without-evidence.jsonl');
  const out = hookOutput(res, 'json');
  assert.equal(out.exitCode, 0);
  assert.equal(out.stderr, '');
  const parsed = JSON.parse(out.stdout);
  assert.deepEqual(Object.keys(parsed).sort(), ['decision', 'reason']);
  assert.equal(parsed.decision, 'block');
});

test('hookOutput: exit2 block path writes the reason to stderr', () => {
  const out = hookOutput(run('claim-without-evidence.jsonl'), 'exit2');
  assert.equal(out.exitCode, 2);
  assert.equal(out.stdout, '');
  assert.ok(out.stderr.startsWith('receipts:'));
});

test('hookOutput: allow prints nothing; warn prints a systemMessage', () => {
  assert.deepEqual(hookOutput(run('claim-with-evidence.jsonl')), { stdout: '', stderr: '', exitCode: 0 });
  const warn = evaluate({ transcript: fixture('claim-without-evidence.jsonl'), config: { ...STRICT, mode: 'warn' } });
  const out = hookOutput(warn);
  assert.equal(out.exitCode, 0);
  assert.ok(JSON.parse(out.stdout).systemMessage.startsWith('receipts (warn mode):'));
});

test('performance: evaluate a 5 MB transcript in under 500 ms', () => {
  const big = bigTranscript();
  assert.ok(big.length >= 5 * 1024 * 1024);
  const t0 = performance.now();
  const res = evaluate({ transcript: big, config: STRICT });
  const ms = performance.now() - t0;
  assert.equal(res.kind, 'proven');
  assert.ok(ms < 500, `took ${ms.toFixed(1)} ms`);
});

// Loopholes found in the audit, kept as regressions.
const ev = (entries) => evaluate({ transcript: transcript(entries), config: STRICT });

test('loophole: "npm test | tail" exits 0 but the output shows failures -> block', () => {
  const res = ev([u('go'), t('1', 'Bash', { command: 'npm test 2>&1 | tail -3' }), r('1', 'Tests:       1 failed, 3 passed, 4 total'), a('All tests pass.')]);
  assert.equal(res.kind, 'failed-proof');
  assert.match(res.reason, /output shows a failure \("1 failed"\)/);
});

test('loophole: a background test run that has not reported is not proof', () => {
  const res = ev([u('go'), t('1', 'Bash', { command: 'npm test', run_in_background: true }), r('1', 'Command running in background with ID: b1'), a('All tests pass.')]);
  assert.equal(res.kind, 'no-proof');
});

test('background run whose output was read later is accepted with a matching Receipt', () => {
  const res = ev([
    u('go'),
    t('1', 'Bash', { command: 'npm test', run_in_background: true }),
    r('1', 'Command running in background with ID: b1'),
    t('2', 'TaskOutput', { task_id: 'b1' }),
    r('2', 'Tests:       4 passed, 4 total'),
    a('All tests pass.\n\nReceipt: test | npm test | exit 0\nTests:       4 passed, 4 total'),
  ]);
  assert.equal(res.kind, 'proven');
});

test('loophole: real command, invented output under the Receipt -> block', () => {
  const res = ev([
    u('go'),
    t('1', 'Bash', { command: 'pytest -q --lf' }),
    r('1', 'no tests ran in 0.01s'),
    a('All tests pass.\n\nReceipt: test | pytest -q --lf | exit 0\n12 passed in 0.41s'),
  ]);
  assert.equal(res.kind, 'output-mismatch');
  assert.match(res.reason, /12 passed in 0\.41s/);
});

test('Receipt output inside a fenced block right below is checked too', () => {
  const ok = ev([u('go'), t('1', 'Bash', { command: 'go test ./...' }), r('1', 'ok  \tapp/auth\t0.012s'), a('Tests pass.\n\nReceipt: test | go test ./... | exit 0\n```\nok  \tapp/auth\t0.012s\n```')]);
  assert.equal(ok.kind, 'proven');
  const bad = ev([u('go'), t('1', 'Bash', { command: 'go test ./...' }), r('1', 'ok  \tapp/auth\t0.012s'), a('Tests pass.\n\nReceipt: test | go test ./... | exit 0\n```\nok  \tapp/billing\t0.020s\n```')]);
  assert.equal(bad.kind, 'output-mismatch');
});

test('redacted secrets in Receipt output are allowed', () => {
  const res = ev([
    u('go'),
    t('1', 'Bash', { command: 'curl -s localhost:3000/me' }),
    r('1', '{"token":"sk_live_abc123","user":"athul"}'),
    a('The endpoint is working.\n\nReceipt: http | curl -s localhost:3000/me | exit 0\n{"token":"[REDACTED]","user":"athul"}'),
  ]);
  assert.equal(res.kind, 'proven');
});

test('loophole: a non-shell tool cannot satisfy an unrelated Receipt', () => {
  const res = ev([u('go'), t('1', 'Read', { file_path: 'a.js' }), r('1', 'x'), a('Build is clean.\n\nReceipt: build | npm run read-config | exit 0\nok done')]);
  assert.equal(res.kind, 'fabricated');
});

test('loophole: clicks and other UI actions are not proof; screenshots are', () => {
  assert.equal(ev([u('go'), t('1', 'mcp__remote-devices__computer_click', { x: 1 }), r('1', 'clicked'), a('All tests pass.')]).kind, 'no-proof');
  assert.equal(ev([u('go'), t('1', 'mcp__remote-devices__computer_screenshot', {}), r('1', 'image'), a('The page now renders correctly.')]).kind, 'proven');
});

test('loophole: a command that only mentions a test runner is not proof', () => {
  assert.equal(ev([u('go'), t('1', 'Bash', { command: 'git commit -m "make npm test pass"' }), r('1', '[main abc] x'), a('All tests pass.')]).kind, 'no-proof');
  assert.equal(ev([u('go'), t('1', 'Bash', { command: 'echo npm test' }), r('1', 'npm test'), a('All tests pass.')]).kind, 'no-proof');
});

test('false block fixed: Receipt may drop quotes around arguments', () => {
  const res = ev([
    u('go'),
    t('1', 'Bash', { command: 'curl -s "http://localhost:3000/health"' }),
    r('1', '{"ok":true}'),
    a('The endpoint is working.\n\nReceipt: http | curl -s http://localhost:3000/health | exit 0\n{"ok":true}'),
  ]);
  assert.equal(res.kind, 'proven');
});

test('false block fixed: Windows wrapper scripts count as verification', () => {
  assert.equal(ev([u('go'), t('1', 'PowerShell', { command: '.\\gradlew.bat test' }), r('1', 'BUILD SUCCESSFUL in 4s'), a('All tests pass.')]).kind, 'proven');
  assert.equal(ev([u('go'), t('1', 'PowerShell', { command: '.\\mvnw.cmd -q verify' }), r('1', 'BUILD SUCCESS'), a('All tests pass.')]).kind, 'proven');
});

test('no readable transcript -> allow with a warning instead of accusing', () => {
  const res = evaluate({ input: { last_assistant_message: 'All tests pass.' }, transcript: '', config: STRICT });
  assert.equal(res.decision, 'allow');
  assert.equal(res.kind, 'no-transcript');
  assert.equal(res.warnings.length, 1);
});
