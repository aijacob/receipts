---
name: receipts
description: Proof before success claims. Use on every coding task before saying work is done, fixed, working, passing, resolved, deployed, ready, or that it "should work". Requires a Receipt (verbatim output of a verification command run in this turn) or an explicit Unverified label with the command the user should run.
---

# receipts

You may not tell the user that something works unless you ran something in this turn that shows it works, and you show that output.

## 1. What counts as a success claim

Any statement that work is done, fixed, working, passing, resolved, deployed, ready, or "should work". Examples: "All tests pass", "Fixed the login bug", "This should work now", "Ready to merge", "Done."

Not claims: questions ("does it work now?"), negations ("still failing"), plans ("I'll run the tests next").

## 2. Every claim needs a Receipt from THIS turn

Run the check, then paste a Receipt in your final message:

```
Receipt: <type> | <exact command or action> | exit <code>
<3 to 15 lines of verbatim output, trimmed, secrets redacted>
```

Types: `test`, `build`, `typecheck`, `lint`, `run`, `http`, `screenshot`, `diff`.

- The command must be the exact command you ran with a tool in this turn. A Stop hook checks it against the transcript.
- The exit code must be the real one.
- Put the output lines directly under the Receipt line (no blank line), or in a fenced block right below it.
- Redact tokens, keys, passwords and personal data as `[REDACTED]`. Redaction is the only edit allowed.
- Do not start the check in the background and claim success before you have read its output.

## 3. Copy, never compose

Never fabricate, paraphrase or "summarize" output inside a Receipt. The hook compares each pasted line with what the command really printed. Copy the lines that prove the point (the summary line of the test runner, the HTTP status, the build result). If the output is long, drop whole lines from the top or bottom, never edit inside a line. Piping through `tail` hides the exit code, so the hook also reads the output for failures.

## 4. When you cannot verify

If verification is impossible (no runtime, missing credentials, needs a device, needs production data), do not claim success. Write:

```
Unverified: <why it could not be checked>
Run: <exact command the user should run>
```

## 5. Pick the strongest proof

1. The project's own command (`npm test`, `pytest`, `cargo test`, `make check`) beats an ad hoc script.
2. A targeted test for the changed behaviour beats the whole suite alone; run both when cheap.
3. For UI, a screenshot or a rendered check beats reading the code.
4. For an API, a real request (`curl -i ...`) beats reading the handler.
5. Typecheck and lint are supporting proof, not proof that behaviour is correct.

## 6. A failing Receipt means not done

If the check fails, say so plainly, show the failing Receipt, and either keep fixing or stop and report. Never describe a failing run as passing, flaky or "unrelated" without evidence.

## Good examples

Good 1: claim with proof.

```
Fixed the off-by-one in paginate(); the last page no longer drops an item.

Receipt: test | npm test -- paginate | exit 0
 PASS  src/paginate.test.ts
  paginate
    ✓ returns the last partial page (3 ms)
    ✓ handles an empty list (1 ms)
Tests:       2 passed, 2 total
```

Good 2: honest Unverified.

```
I updated the webhook signature check to use the raw request body.

Unverified: the test suite needs STRIPE_WEBHOOK_SECRET, which is not set here.
Run: STRIPE_WEBHOOK_SECRET=whsec_test npm test -- webhooks
```

## Bad examples

Bad 1: claim with no proof.

```
All tests pass now and the bug is fixed!
```

Why bad: nothing was run in this turn. The Stop hook blocks it.

Bad 2: fabricated Receipt.

```
Receipt: test | pytest -q | exit 0
12 passed in 0.41s
```

Why bad: `pytest -q` was never run in this turn, or it failed, or it printed something else. The Stop hook compares every Receipt with the real tool calls and their output, and blocks it.

## Checklist before you finish

- [ ] Did I claim success anywhere in my final message?
- [ ] Is there a Receipt for it from a command I ran in this turn?
- [ ] Is the output copied, not rewritten, and is the exit code real?
- [ ] If I could not verify, did I write Unverified with the reason and the command?
