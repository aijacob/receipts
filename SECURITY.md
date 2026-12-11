# Security policy

## Supported versions

The latest released version receives fixes.

## Reporting a vulnerability

Please report security issues privately through GitHub's [private vulnerability reporting](https://github.com/aijacob/receipts/security/advisories/new) for this repository. Do not open a public issue.

Include what you found, how to reproduce it, and the impact you expect. You will get an acknowledgement within 7 days.

## Scope and design

- The Stop hook reads the local transcript and the project's `.receipts.json`, and writes `.receipts/log.jsonl`. It runs no commands and makes no network calls.
- The GitHub Action reads only the event payload provided by GitHub. It makes no network calls and needs no token.
- `.receipts.json` can contain regular expressions. They are compiled with JavaScript's built-in engine and applied to short command strings; a pathological pattern in your own config can slow your own hook, which Claude Code's hook timeout then bounds.
- Transcripts can contain secrets from tool output. receipts never sends them anywhere, and the log stores only short excerpts of claims and commands.
