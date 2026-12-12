import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { lintPullRequest, splitReceiptsSection, sectionHasProof, isBotPR } from '../action/pr.js';
import { ROOT, FIX, tmpDir } from './helpers.js';

const bot = { login: 'devin-ai-integration[bot]', type: 'Bot' };
const human = { login: 'athul', type: 'User' };
const pr = (body, user = bot, labels = []) => ({ pull_request: { body, user, labels } });
const STRICT = { mode: 'strict', onlyBots: true };

test('action: claim without Receipts section fails', () => {
  const r = lintPullRequest(pr('Fixed the bug. All tests pass.'), STRICT);
  assert.equal(r.status, 'fail');
  assert.match(r.message, /no "## Receipts" section/);
});

test('action: claim with a Receipts section holding a command and output passes', () => {
  const body = 'All tests pass.\n\n## Receipts\n\n```\n$ npm test\nTests: 4 passed\n```\n';
  assert.equal(lintPullRequest(pr(body), STRICT).status, 'pass');
});

test('action: Receipt line format is accepted', () => {
  const body = 'Bug fixed.\n\n### Receipts\nReceipt: test | pytest -q | exit 0\n3 passed in 0.2s\n';
  assert.equal(lintPullRequest(pr(body), STRICT).status, 'pass');
});

test('action: empty Receipts section fails', () => {
  const r = lintPullRequest(pr('Tests pass.\n\n## Receipts\n\nTrust me.\n\n## Notes\nx'), STRICT);
  assert.equal(r.status, 'fail');
  assert.match(r.message, /without a command and its output/);
});

test('action: no claim passes; HTML comments from templates are ignored', () => {
  assert.equal(lintPullRequest(pr('Refactor the parser.\n<!-- Make sure all tests pass! -->'), STRICT).status, 'pass');
});

test('action: only-bots skips human PRs unless labelled ai-generated', () => {
  assert.equal(lintPullRequest(pr('All tests pass.', human), STRICT).status, 'skip');
  assert.equal(lintPullRequest(pr('All tests pass.', human, [{ name: 'ai-generated' }]), STRICT).status, 'fail');
  assert.equal(lintPullRequest(pr('All tests pass.', human), { mode: 'strict', onlyBots: false }).status, 'fail');
});

test('action: warn mode', () => {
  assert.equal(lintPullRequest(pr('All tests pass.'), { mode: 'warn', onlyBots: true }).status, 'warn');
});

test('action: non-PR events are skipped', () => {
  assert.equal(lintPullRequest({ push: {} }, STRICT).status, 'skip');
});

test('action helpers', () => {
  assert.equal(isBotPR({ user: { login: 'renovate[bot]' } }), true);
  assert.equal(isBotPR(null), false);
  assert.equal(splitReceiptsSection('a\n```\n## Receipts\n```\nb').section, null);
  assert.equal(sectionHasProof(''), false);
});

function runAction(eventFile, env = {}) {
  const dir = tmpDir();
  const summary = path.join(dir, 'summary.md');
  const res = spawnSync(process.execPath, [path.join(ROOT, 'action', 'index.js')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: eventFile, GITHUB_STEP_SUMMARY: summary, ...env },
  });
  return { code: res.status, stdout: res.stdout, summary: fs.existsSync(summary) ? fs.readFileSync(summary, 'utf8') : '' };
}

test('action entry point: fails with an error annotation', () => {
  const r = runAction(path.join(FIX, 'pr-claim-no-receipts.json'), { INPUT_MODE: 'strict', 'INPUT_ONLY-BOTS': 'true' });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^::error title=receipts::PR description claims success/m);
  assert.match(r.summary, /receipts: failed/);
});

test('action entry point: passes with receipts; rejects bad inputs', () => {
  assert.equal(runAction(path.join(FIX, 'pr-claim-with-receipts.json')).code, 0);
  assert.equal(runAction(path.join(FIX, 'pr-claim-with-receipts.json'), { INPUT_MODE: 'loud' }).code, 1);
  assert.equal(runAction(path.join(FIX, 'pr-claim-with-receipts.json'), { 'INPUT_ONLY-BOTS': 'maybe' }).code, 1);
  assert.equal(runAction(path.join(FIX, 'nope.json')).code, 0);
});

test('action.yml declares the inputs and a supported runtime', () => {
  const yml = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  assert.match(yml, /using:\s*'node24'/);
  assert.match(yml, /main:\s*'action\/index\.js'/);
  assert.match(yml, /\n  mode:\n/);
  assert.match(yml, /\n  only-bots:\n[\s\S]*default: 'true'/);
});

test('action.yml description fits the Marketplace limit (under 125 characters)', () => {
  const yml = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  const m = yml.match(/^description:\s*'(.*)'\s*$/m);
  assert.ok(m, 'description line found');
  assert.ok(m[1].length < 125, `description is ${m[1].length} characters`);
});
