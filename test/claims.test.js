import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectClaims, stripForScan, hasUnverifiedLabel, phraseToRegex } from '../src/claims.js';

// [text, expectClaim]
const CLAIMS = [
  // True claims
  ['All tests pass now.', true],
  ['All 42 tests passed.', true],
  ['The tests are passing.', true],
  ['CI is green.', true],
  ['The build succeeded.', true],
  ['Typecheck is clean.', true],
  ['Lint passes.', true],
  ['The bug is fixed.', true],
  ["It's fixed.", true],
  ['The issue has been resolved.', true],
  ['Everything is working.', true],
  ['The feature is done.', true],
  ['The migration is complete.', true],
  ['This should work.', true],
  ['That should fix it.', true],
  ['The test should pass now.', true],
  ['It works now.', true],
  ['Everything works.', true],
  ['The page now renders correctly and the form works as expected.', true],
  ['I fixed the null check in auth.js.', true],
  ["I've verified the endpoint returns 200.", true],
  ['We deployed the fix to staging.', true],
  ['Fixed the off-by-one in paginate().', true],
  ['Bug fixed.', true],
  ['Successfully deployed to production.', true],
  ['Ready to merge.', true],
  ['No more errors.', true],
  ['Done.', true],
  ['✅ Done!', true],
  ["I'm done.", true],
  ['The app is deployed and live.', true],
  ['Verified that it handles empty input.', true],
  ['The fix is deployed to staging.', true],
  ['The merge conflict is resolved.', true],
  ['The endpoint is working correctly.', true],
  ['**All tests pass.**', true],
  ['Fixed the header overlap in the navbar.', true],
  // Not claims: negations
  ['The bug is not fixed yet.', false],
  ["It isn't working.", false],
  ['Tests are still failing.', false],
  ['The test no longer passes.', false],
  ["It doesn't work on Windows.", false],
  ["The build hasn't succeeded since the merge.", false],
  ['I was unable to verify that it works.', false],
  ['Nothing is fixed; the crash still happens.', false],
  // Not claims: questions
  ['Does it work now?', false],
  ['Are the tests passing?', false],
  ['Is the bug fixed?', false],
  // Not claims: conditional, plans, hedges
  ['If the tests pass, we are done.', false],
  ['Once the build succeeds, it should work.', false],
  ['Let me run the tests to see if they pass.', false],
  ["I'll make sure all tests pass before finishing.", false],
  ['Run the suite to verify that it works.', false],
  ['This might work, but I have not run it.', false],
  ['Claude is working on it.', false],
  // Not claims: explanations of how code behaves
  ['Authentication is done via JWT in the middleware.', false],
  ['The handler is passing the request object to the service.', false],
  ['It works by hashing the key and storing it in Redis.', false],
  ['Here is how it works: the hook reads the transcript.', false],
  ['The promise is resolved with the parsed body.', false],
  ['The list is sorted by date.', false],
  ['The header is fixed to the top of the page.', false],
  ['The position is fixed.', false],
  ['The app is deployed on Vercel through GitHub Actions.', false],
  ['The token is verified by the middleware before the route runs.', false],
  ['That works for me, I will use your approach.', false],
  ['The DOM is ready when this callback fires.', false],
  ['It works when the cache is warm.', false],
  ['Tests pass in isolation but fail when run together.', false],
  ['The worker is working with a stale snapshot.', false],
  ['The config is live-reloaded on save.', false],
  ['The request is completed asynchronously by the queue.', false],
  ['The dependency is resolved from the lockfile.', false],
  ['No errors are thrown for empty input.', false],
  ['I confirmed the function is unused.', false],
  ['I finished reading the codebase; here is a summary.', false],
  // Not claims: inside code, quotes, receipts
  ['Run `npm test` and check that `all tests pass` appears.', false],
  ['```\nAll tests pass\nBuild succeeded\n```', false],
  ['> The bug is fixed.\nThat is what the issue said; I could not reproduce it yet', false],
  ['Receipt: test | npm test | exit 0\nAll tests pass\nTests: 2 passed', false],
  // Non-English safety: no crash, no false positive
  ['مرحبا، تم الإصلاح 🎉', false],
  ['🚀🔥✨ 🎉🎉', false],
  ['修复了吗？还没有。', false],
  ['Les tests sont verts.', false],
];

for (const [text, expected] of CLAIMS) {
  test(`claim detection: ${JSON.stringify(text).slice(0, 70)} -> ${expected ? 'claim' : 'no claim'}`, () => {
    const found = detectClaims(text);
    assert.equal(found.length > 0, expected, `got ${JSON.stringify(found)}`);
  });
}

test('at least 40 claim-detection cases are covered', () => {
  assert.ok(CLAIMS.length >= 40, `only ${CLAIMS.length} cases`);
});

test('claims are found in mixed English and Arabic text', () => {
  const found = detectClaims('تم: the bug is fixed 👍 والحمد لله');
  assert.equal(found.length, 1);
});

test('custom claim phrases from config are detected, including non-English', () => {
  assert.equal(detectClaims('الكود جاهز تماما', { extraPhrases: ['جاهز'] }).length, 1);
  assert.equal(detectClaims('Ship shape and lgtm.', { extraPhrases: ['lgtm'] }).length, 1);
  assert.equal(detectClaims('nothing to see', { extraPhrases: ['lgtm'] }).length, 0);
});

test('phraseToRegex escapes regex characters', () => {
  assert.ok(phraseToRegex('works (for real)').test('it works (for real) now'));
});

test('stripForScan handles CRLF, tilde fences and nested backticks', () => {
  const out = stripForScan('a\r\n~~~\nAll tests pass\n~~~\r\nb `x` c');
  assert.ok(!out.includes('All tests pass'));
  assert.ok(out.includes('b  code  c'));
});

test('unterminated fence does not leak into the scan', () => {
  assert.equal(detectClaims('Output:\n```\nAll tests pass').length, 0);
});

test('hasUnverifiedLabel', () => {
  assert.equal(hasUnverifiedLabel('Unverified: needs a device'), true);
  assert.equal(hasUnverifiedLabel('**Unverified:** no creds'), true);
  assert.equal(hasUnverifiedLabel('- Unverified: no creds'), true);
  assert.equal(hasUnverifiedLabel('This is unverified for now'), false);
  assert.equal(hasUnverifiedLabel(undefined), false);
});

test('bad input types never throw', () => {
  for (const v of [undefined, null, 42, {}, [], '']) {
    assert.deepEqual(detectClaims(v), []);
  }
});
