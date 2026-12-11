import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadConfig, validateConfig, configPath, DEFAULTS } from '../src/config.js';
import { resolveTranscriptPath } from '../src/transcript.js';
import { logPath } from '../src/log.js';
import { claudeTargets, projectHookArg } from '../src/cli.js';

const reader = (text) => () => {
  if (text === null) throw Object.assign(new Error('nope'), { code: 'ENOENT' });
  return text;
};

test('no config file -> defaults, no warnings', () => {
  const { config, warnings } = loadConfig('/p', {}, { readFile: reader(null) });
  assert.deepEqual(config, { ...DEFAULTS, claimPhrases: [], verifyPatterns: [] });
  assert.deepEqual(warnings, []);
});

test('invalid JSON config -> warning and defaults', () => {
  const { config, warnings } = loadConfig('/p', {}, { readFile: reader('{ mode: strict') });
  assert.equal(config.mode, 'strict');
  assert.match(warnings[0], /not valid JSON/);
});

test('bad fields fall back individually with warnings', () => {
  const { config, warnings } = validateConfig({ mode: 'loud', blockWith: 'shout', claimPhrases: 'x', verifyPatterns: [1], log: 'yes', extra: 1 });
  assert.equal(config.mode, 'strict');
  assert.equal(config.blockWith, 'json');
  assert.deepEqual(config.claimPhrases, []);
  assert.equal(config.log, true);
  assert.equal(warnings.length, 6);
});

test('valid config is applied; RECEIPTS_MODE overrides mode', () => {
  const text = JSON.stringify({ mode: 'warn', blockWith: 'exit2', claimPhrases: ['lgtm'], verifyPatterns: ['^just test'], log: false });
  const a = loadConfig('/p', {}, { readFile: reader(text) });
  assert.equal(a.config.mode, 'warn');
  assert.equal(a.config.blockWith, 'exit2');
  const b = loadConfig('/p', { RECEIPTS_MODE: 'OFF' }, { readFile: reader(text) });
  assert.equal(b.config.mode, 'off');
  const c = loadConfig('/p', { RECEIPTS_MODE: 'maybe' }, { readFile: reader(text) });
  assert.equal(c.config.mode, 'warn');
  assert.match(c.warnings.at(-1), /RECEIPTS_MODE/);
});

test('config with a UTF-8 BOM is accepted', () => {
  const { config } = loadConfig('/p', {}, { readFile: reader('\uFEFF{"mode":"warn"}') });
  assert.equal(config.mode, 'warn');
});

test('Windows paths: config, log and init targets use path.win32', () => {
  const cwd = 'C:\\Users\\athul\\code\\app';
  assert.equal(configPath(cwd, path.win32), 'C:\\Users\\athul\\code\\app\\.receipts.json');
  assert.equal(logPath(cwd, path.win32), 'C:\\Users\\athul\\code\\app\\.receipts\\log.jsonl');
  const t = claudeTargets(cwd, path.win32);
  assert.equal(t.settings, 'C:\\Users\\athul\\code\\app\\.claude\\settings.json');
  assert.equal(t.hook, 'C:\\Users\\athul\\code\\app\\.claude\\receipts\\hooks\\stop.mjs');
  assert.equal(t.skill, 'C:\\Users\\athul\\code\\app\\.claude\\skills\\receipts\\SKILL.md');
  // The hook argument written into settings.json is a placeholder path with forward slashes.
  assert.equal(projectHookArg(), '${CLAUDE_PROJECT_DIR}/.claude/receipts/hooks/stop.mjs');
});

test('Windows paths: transcript "~" expansion with both separators', () => {
  const home = 'C:\\Users\\athul';
  assert.equal(
    resolveTranscriptPath('~/.claude/projects/C--code-app/abc.jsonl', home, path.win32),
    'C:\\Users\\athul\\.claude\\projects\\C--code-app\\abc.jsonl',
  );
  assert.equal(resolveTranscriptPath('~\\.claude\\x.jsonl', home, path.win32), 'C:\\Users\\athul\\.claude\\x.jsonl');
  assert.equal(resolveTranscriptPath('C:/Users/athul/.claude/x.jsonl', home, path.win32), 'C:\\Users\\athul\\.claude\\x.jsonl');
  assert.equal(resolveTranscriptPath('', home, path.win32), '');
});

test('POSIX paths: transcript "~" expansion', () => {
  assert.equal(resolveTranscriptPath('~/.claude/x.jsonl', '/home/a', path.posix), '/home/a/.claude/x.jsonl');
  assert.equal(resolveTranscriptPath('/abs/x.jsonl', '/home/a', path.posix), '/abs/x.jsonl');
});
