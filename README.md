<p align="center">
  <img src="assets/hero.png" alt="receipts: proof before your coding agent can say done" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-blue.svg" alt="License: Apache 2.0"></a>
  <a href="https://www.npmjs.com/package/@aijacob/receipts"><img src="https://img.shields.io/npm/v/@aijacob/receipts.svg" alt="npm version"></a>
  <a href="https://github.com/aijacob/receipts/actions/workflows/ci.yml"><img src="https://github.com/aijacob/receipts/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<p align="center">
  <a href="#install">Install</a> &middot;
  <a href="#how-it-works">How it works</a> &middot;
  <a href="#receipt-format">Receipt format</a> &middot;
  <a href="#configuration">Configuration</a> &middot;
  <a href="#github-action">GitHub Action</a> &middot;
  <a href="#faq">FAQ</a>
</p>

# receipts

**Your coding agent lies about being done. receipts makes it show proof before it can say "done", "fixed", "works" or "passing".**

Coding agents end turns with "All tests pass" after running nothing, or paste test output they never produced. receipts is a Claude Code plugin, an agent skill, a CLI and a GitHub Action that make every success claim come with proof from the same turn: a **Receipt**, the real command and its real output.

<p align="center">
  <img src="assets/before-after.png" alt="Without receipts the agent says all tests pass after running nothing. With receipts the Stop hook blocks the claim, the agent runs the tests, finds a failure, fixes it and ends with a real Receipt." width="100%">
</p>

## Install

Run one command in your project root.

| Agent | Command | What you get |
| :- | :- | :- |
| **Claude Code** (plugin, every project) | `claude plugin marketplace add aijacob/receipts && claude plugin install receipts@aijacob-receipts` | Skill and enforcing Stop hook |
| **Claude Code** (this repo only) | `npx @aijacob/receipts init --claude` | Skill and Stop hook in `.claude/`, committed with the repo |
| **Codex** | `npx @aijacob/receipts init --codex` | A rules block appended to `AGENTS.md` |
| **Cursor** | `npx @aijacob/receipts init --cursor` | `.cursor/rules/receipts.mdc`, always applied |
| **OpenCode** | `npx @aijacob/receipts init --opencode` | `.opencode/receipts.md`, added to `instructions` in `opencode.json` |
| **All of the project files** | `npx @aijacob/receipts init --all` | Everything above except the plugin |

Inside a Claude Code session you can also run `/plugin marketplace add aijacob/receipts`, then `/plugin install receipts@aijacob-receipts`.

- `init` never overwrites your content. It appends marked blocks (`receipts:start` / `receipts:end`), merges the Stop hook into an existing `.claude/settings.json`, and a second run changes nothing.
- Pick one Claude Code option, the plugin or `init --claude`, not both, or the hook runs twice.
- Requires Node 20 or newer. No dependencies.
- Claude Code enforces receipts with a hook. For Codex, Cursor and OpenCode the rules are instructions to the agent; add the [GitHub Action](#github-action) to enforce them at review time.

## How it works

<p align="center">
  <img src="assets/how-it-works.png" alt="The Stop hook finds success claims in the final message, reads only the current turn of the transcript, matches each claim and Receipt against commands that really ran, then allows or blocks with a reason." width="100%">
</p>

1. **The skill** (`skills/receipts/SKILL.md`) gives the agent the rules: every success claim needs a Receipt from a tool call made in this turn, output is copied and never paraphrased, and anything that cannot be checked is labelled `Unverified:` with the command you should run.
2. **The Stop hook** (`hooks/stop.mjs`) runs when the agent tries to finish:
   - It reads only the current turn: everything after your last real message. Tool results and system reminders do not count as your messages.
   - It scans the final message for success claims, after removing code blocks, inline code, quotes and Receipt output. Negations ("not fixed"), questions ("does it work now?"), conditions ("if the tests pass") and explanations of how code behaves ("auth is done via JWT", "it works by hashing the key") are not claims.
   - It looks for proof in the same turn: a verification command (npm, pnpm, yarn and bun scripts, Jest, Vitest, pytest, go test, cargo test, dotnet test, Maven, Gradle, PHPUnit, RSpec, tsc, ESLint, Ruff, mypy, builds, curl, Playwright, screenshots and more) that finished, with its exit code and output. Commands only mentioned in another command, such as a commit message, do not count.
   - It checks every `Receipt:` line against the commands that really ran, and the pasted lines against what the command really printed.

| Situation | Result |
| :- | :- |
| No success claim | allow |
| Claim, and the last verification run passed | allow |
| Claim labelled `Unverified:` with a reason | allow |
| Claim, no verification command ran this turn | **block**: "receipts: you claimed success without proof..." |
| Claim, but the last run failed (exit code, or failures in the output when a pipe hid the exit code) | **block** |
| Receipt cites a command that never ran | **block**, naming the command |
| Receipt says `exit 0`, the command failed | **block** |
| Output under a Receipt is not what the command printed | **block**, quoting the first line that does not match |

Blocking uses the documented Stop hook contract: `{"decision":"block","reason":"..."}` on stdout with exit 0, or exit 2 with the reason on stderr (`blockWith: "exit2"`). It blocks at most once per turn: when Claude Code reports `stop_hook_active`, the hook steps aside. If anything inside the hook fails, or the transcript cannot be read, it allows the stop and prints a one-line warning, so it never breaks a session and never accuses without evidence. It runs in about 55 ms on a 5 MB transcript.

## Receipt format

```text
Receipt: <type> | <exact command or action> | exit <code>
<3 to 15 lines of verbatim output, trimmed, secrets redacted as [REDACTED]>
```

Types: `test`, `build`, `typecheck`, `lint`, `run`, `http`, `screenshot`, `diff`. The output can also go in a fenced block right below the Receipt line.

A Receipt for any command that really ran counts as proof, so project-specific checks such as `./scripts/smoke.sh` work without configuration.

When something cannot be verified here:

```text
Unverified: the suite needs STRIPE_WEBHOOK_SECRET, which is not set.
Run: STRIPE_WEBHOOK_SECRET=whsec_test npm test -- webhooks
```

## Configuration

Optional `.receipts.json` in the project root:

```json
{
  "$schema": "https://raw.githubusercontent.com/aijacob/receipts/main/schema/receipts.schema.json",
  "mode": "strict",
  "blockWith": "json",
  "claimPhrases": ["lgtm", "ship it"],
  "verifyPatterns": ["^just\\s+verify\\b", "^make\\s+e2e\\b"],
  "log": true
}
```

| Key | Default | Meaning |
| :- | :- | :- |
| `mode` | `"strict"` | `strict` blocks, `warn` allows and shows a warning, `off` disables the hook |
| `blockWith` | `"json"` | `json`: decision JSON on stdout. `exit2`: reason on stderr, exit code 2 |
| `claimPhrases` | `[]` | Extra phrases that count as success claims, in any language |
| `verifyPatterns` | `[]` | Extra regexes (case-insensitive) for commands that count as verification |
| `log` | `true` | Write decisions to `.receipts/log.jsonl`, keeping the last 1,000 lines |

`RECEIPTS_MODE=strict|warn|off` in the environment overrides `mode`. A bad config never stops the hook: each bad field prints a warning and falls back to its default.

## CLI

```text
receipts init [--claude|--codex|--cursor|--opencode|--all] [--force]
receipts check <transcript.jsonl> [--json]   exit 0 allow, 1 block
receipts stats [--json]                      summarize .receipts/log.jsonl
receipts --help | --version
```

Check a real session. Claude Code keeps transcripts at `~/.claude/projects/<project>/<session-id>.jsonl`:

```bash
npx @aijacob/receipts check ~/.claude/projects/<project>/<session-id>.jsonl --json
```

## GitHub Action

Fails pull requests whose description says tests pass or a bug is fixed, but has no `## Receipts` section with a command and its output.

```yaml
# .github/workflows/receipts.yml
name: receipts
on:
  pull_request:
    types: [opened, edited, synchronize, reopened, labeled]
permissions:
  contents: read
jobs:
  receipts:
    runs-on: ubuntu-latest
    steps:
      - uses: aijacob/receipts@v0.1.1
        with:
          mode: strict      # or "warn" to annotate without failing
          only-bots: true   # only PRs from bot accounts or labelled "ai-generated"
```

A passing PR description:

````markdown
Fixed the flaky login redirect test.

## Receipts

```
$ npm test -- login
Tests:       14 passed, 14 total
```
````

The Action reads only the event payload GitHub provides. It needs no token and makes no network calls.

## FAQ

**It blocked something that was not a claim.** Please [open an issue](https://github.com/aijacob/receipts/issues/new/choose) with the sentence. Meanwhile, set `"mode": "warn"`, or add your project's check command to `verifyPatterns`. `receipts check <transcript> --json` shows which sentence matched and which commands counted.

**How do I turn it off?** For one shell: `RECEIPTS_MODE=off`. For a project: `{"mode": "off"}` in `.receipts.json`. To remove it: `claude plugin uninstall receipts@aijacob-receipts`, or delete the Stop hook entry that `init --claude` added to `.claude/settings.json`.

**Can it loop forever?** No. It steps aside when Claude Code reports `stop_hook_active`, and Claude Code also caps consecutive Stop hook blocks.

**Does it run my tests?** No. It never runs anything. It reads the transcript and checks what the agent ran.

**What about long test runs in the background?** A background run is not proof until its output has been read. Once the agent reads it and pastes a matching Receipt, it counts.

**Privacy.** Nothing leaves your machine. The hook reads the local transcript, writes an optional local log to `.receipts/log.jsonl` (that folder ignores itself in git), and makes no network calls.

**Claude Code changed its transcript format.** The parser skips entry types and lines it does not understand, and the hook never crashes. If it cannot read the turn, it allows the stop with a warning instead of guessing. [docs/REFERENCES.md](docs/REFERENCES.md) lists exactly what it relies on.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[Apache 2.0](LICENSE) &copy; 2026 Athul Iyju Jacob

**Using receipts in your own project?** If you share it or something built on it, keep the [NOTICE](https://github.com/aijacob/receipts/blob/main/NOTICE) file with it, as the license asks. A visible credit is optional and always welcome:

```md
[![Made with receipts](https://img.shields.io/badge/made_with-receipts-blue)](https://github.com/aijacob/receipts)
```
