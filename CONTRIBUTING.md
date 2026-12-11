# Contributing

Thanks for helping make coding agents more honest.

## Ground rules

- Zero runtime dependencies. Plain JavaScript, ESM, Node 20 or newer.
- Works on Windows, macOS and Linux. No shell scripts; use `node:path`, handle CRLF.
- The Stop hook must never crash Claude Code and must stay well under 500 ms on a 5 MB transcript.
- No em dashes in docs or messages.

## Setup

```bash
git clone https://github.com/aijacob/receipts.git
cd receipts
npm test
```

There is nothing to install. Tests use `node:test`.

## Reporting a false positive or a missed claim

The most useful issue is one sentence plus what you expected. Even better, a pull request that adds the sentence to the table in `test/claims.test.js`.

To see why a real session was blocked:

```bash
node bin/receipts.js check path/to/session.jsonl --json
```

Remove anything private from transcripts before sharing them.

## Adding a verification command

Add a pattern to `DEFAULT_VERIFY_PATTERNS` in `src/evidence.js` and a case to `test/evidence.test.js`. Patterns should match the command at the start of a shell segment so that `echo npm test` does not count.

## Exercising the hook by hand

```bash
node -e "process.stdout.write(JSON.stringify({hook_event_name:'Stop',stop_hook_active:false,cwd:process.cwd(),transcript_path:'test/fixtures/claim-without-evidence.jsonl'}))" | node hooks/stop.mjs
```

## Pull requests

- Keep changes focused and covered by tests.
- Run `npm test` on your platform before opening the PR. CI runs Ubuntu, Windows and macOS on Node 20 and 22.
- If your PR description says tests pass, include a `## Receipts` section. This repo checks its own PRs.
