import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyCommand, parseReceipts, normalizeCommand } from '../src/evidence.js';

const VERIFY = [
  ['npm test', 'test'],
  ['npm run test:unit', 'test'],
  ['pnpm test', 'test'],
  ['yarn test --watch=false', 'test'],
  ['bun test', 'test'],
  ['npx vitest run', 'test'],
  ['node --test', 'test'],
  ['pytest -q', 'test'],
  ['python -m pytest tests/', 'test'],
  ['go test ./...', 'test'],
  ['cargo test', 'test'],
  ['dotnet test', 'test'],
  ['mvn -q test', 'test'],
  ['./gradlew test', 'test'],
  ['php artisan test', 'test'],
  ['bundle exec rspec', 'test'],
  ['npx tsc --noEmit', 'typecheck'],
  ['npx eslint .', 'lint'],
  ['ruff check .', 'lint'],
  ['mypy src', 'typecheck'],
  ['npm run build', 'build'],
  ['curl -i http://localhost:3000/health', 'http'],
  ['npx playwright screenshot http://localhost:3000 out.png', 'screenshot'],
  ['cd app && npm test', 'test'],
];
for (const [cmd, type] of VERIFY) {
  test(`classify verification command: ${cmd}`, () => assert.equal(classifyCommand(cmd), type));
}

for (const cmd of ['ls -la', 'cat package.json', 'git status', 'echo all tests pass', 'grep -r test src', 'mkdir tests']) {
  test(`not a verification command: ${cmd}`, () => assert.equal(classifyCommand(cmd), null));
}

test('parseReceipts handles pipes in the command, bold, bullets and CRLF', () => {
  const rs = parseReceipts('**Receipt:** test | npm test 2>&1 | tail -5 | exit 0\r\n- Receipt: http | `curl -i localhost:3000` | exit 0\nReceipt: test | <command> | exit 0');
  assert.equal(rs.length, 2);
  assert.equal(rs[0].command, 'npm test 2>&1 | tail -5');
  assert.equal(rs[1].command, 'curl -i localhost:3000');
  assert.equal(rs[1].exit, 0);
});

test('normalizeCommand collapses whitespace and strips prompts', () => {
  assert.equal(normalizeCommand('$  npm   test\n'), 'npm test');
  assert.equal(normalizeCommand('PS C:\\app> npm test'), 'npm test');
  assert.equal(normalizeCommand(null), '');
});

test('commandSegments splits outside quotes and strips wrappers', async () => {
  const { commandSegments } = await import('../src/evidence.js');
  assert.deepEqual(commandSegments('cd app && CI=1 npm test -- --run'), ['cd app', 'npm test -- --run']);
  assert.deepEqual(commandSegments('git commit -m "a; npm test | b"'), ['git commit -m "a; npm test | b"']);
  assert.deepEqual(commandSegments('sudo -E timeout 60 pytest -q'), ['pytest -q']);
  assert.deepEqual(commandSegments('(cd web; pnpm build)'), ['cd web', 'pnpm build']);
});

test('outputShowsFailure spots failures hidden by a pipe, and ignores clean runs', async () => {
  const { outputShowsFailure } = await import('../src/evidence.js');
  for (const s of ['Tests:  1 failed, 2 passed', ' FAIL  src/a.test.ts', 'FAILED tests/test_x.py::test_a', '--- FAIL: TestX (0.00s)', 'test result: FAILED. 1 passed; 1 failed', 'Found 3 errors in 2 files.', '\u001b[31m2 failing\u001b[0m']) {
    assert.ok(outputShowsFailure(s), s);
  }
  for (const s of ['Tests: 5 passed, 0 failed', '12 passed in 0.4s', 'ok  \tapp\t0.01s', 'Found 0 errors.', '1 error handling test passed', '']) {
    assert.equal(outputShowsFailure(s), null, s);
  }
});

for (const cmd of ['uv run pytest -q', 'poetry run python -m pytest', './node_modules/.bin/jest', 'turbo run test', 'just test', 'CI=true npm test', 'timeout 120 cargo test']) {
  test(`classify verification command (wrapped): ${cmd}`, () => assert.ok(classifyCommand(cmd)));
}
for (const cmd of ['echo npm test', 'git commit -m "fix: make pytest pass"', 'cat jest.config.js', 'ls screenshot.png']) {
  test(`not a verification command (mention only): ${cmd}`, () => assert.equal(classifyCommand(cmd), null));
}
