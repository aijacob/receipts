# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

- The license is now Apache 2.0 instead of MIT, with a NOTICE file that credits Athul Iyju Jacob. Versions already released stay under MIT.

## [0.1.1] - 2026-12-12

### Fixed

- Shortened the GitHub Action description to fit the Marketplace's 125-character limit. No behaviour changes.

## [0.1.0] - 2026-12-11

### Added

- `receipts` agent skill: success claims need a Receipt from a tool call in the same turn, or an `Unverified:` label with the command to run.
- Claude Code plugin and marketplace manifest with a Stop hook that blocks:
  - success claims with no verification command in the turn,
  - claims whose last verification run failed, including failures hidden by a pipe such as `npm test | tail`,
  - Receipts for commands that were never run,
  - Receipts that report exit 0 for a command that failed,
  - Receipts whose pasted output is not what the command printed.
- Claim detection that ignores code, quotes, questions, negations, conditions and explanations of how code behaves.
- Background commands count as proof only once their output has been read.
- Modes `strict`, `warn`, `off` via `.receipts.json` or `RECEIPTS_MODE`; block via decision JSON or exit 2. JSON Schema for the config file.
- Local decision log at `.receipts/log.jsonl`, capped at 1,000 lines, git-ignored automatically.
- CLI: `receipts init` (Claude Code, Codex, Cursor, OpenCode; idempotent), `receipts check`, `receipts stats`.
- GitHub Action that requires a `## Receipts` section in PR descriptions that claim success.
