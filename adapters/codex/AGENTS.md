## receipts: proof before "done"

Before you say work is done, fixed, working, passing, resolved, deployed, ready, or that it "should work", show proof from a command you ran in this session turn.

1. Run the project's own check (tests, build, typecheck, lint, a real HTTP request, a screenshot for UI).
2. Put a Receipt in your final message, with the output copied verbatim:

   ```
   Receipt: <test|build|typecheck|lint|run|http|screenshot|diff> | <exact command> | exit <code>
   <3 to 15 lines of real output, secrets redacted>
   ```

3. Never fabricate, paraphrase or summarize output inside a Receipt. The command must be one you actually ran.
4. If you cannot verify (no runtime, missing credentials, needs a device), do not claim success. Write `Unverified: <reason>` and `Run: <exact command for the user>`.
5. If the check fails, the task is not done. Say so plainly and show the failing Receipt.
