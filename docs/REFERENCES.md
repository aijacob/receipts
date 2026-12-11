# References

Every config shape in this repo was checked against these pages on 2026-12-11, not written from memory.

## Claude Code hooks

- Hooks reference: https://code.claude.com/docs/en/hooks
  (docs.claude.com/en/docs/claude-code/hooks redirects here)
- Stop input (`stop_hook_active`, `last_assistant_message`, `background_tasks`, `session_crons`): https://code.claude.com/docs/en/hooks#stop-input
- Stop decision control (`decision: "block"` + `reason`, exit 2 + stderr): https://code.claude.com/docs/en/hooks#stop-decision-control
- Environment variables exported to hooks (`CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`): https://code.claude.com/docs/en/plugins/manifest-reference#where-each-variable-resolves
- Exec form and shell form (`command: "node"` + `args`, works on Windows because `node.exe` is a real binary): https://code.claude.com/docs/en/hooks#exec-form-and-shell-form
- Stop hook block cap (8 consecutive continuations): https://code.claude.com/docs/en/hooks-guide#stop-hook-hits-the-block-cap

What receipts relies on:

| Fact | Where it is used |
| :- | :- |
| Stop input has `stop_hook_active`; `true` means Claude is already continuing because of a Stop hook | `hooks/stop.mjs` exits 0 immediately |
| Stop input has `last_assistant_message`; the transcript may lag the final message | `src/decide.js` prefers it for the claim scan, the transcript is used for tool evidence |
| Blocking: print `{"decision":"block","reason":"..."}` on stdout and exit 0, or exit 2 with the reason on stderr | `blockWith: "json"` (default) or `"exit2"` |
| `systemMessage` is a warning shown to the user | warn mode |
| Hooks receive `CLAUDE_PROJECT_DIR` (the project root) in their environment; `cwd` in the input can be a subdirectory | config and log are read from `CLAUDE_PROJECT_DIR`, falling back to `cwd` |
| Bash tool calls carry `run_in_background`; the first result of a background call is only a task id | background runs are not proof until their output is read |
| Plugin hooks live in `hooks/hooks.json` with a top-level `"hooks"` wrapper | `hooks/hooks.json` |
| Stop has no matcher support | no `matcher` in `hooks/hooks.json` |

## Plugins and marketplaces

- Plugin manifest reference: https://code.claude.com/docs/en/plugins/manifest-reference
- Create a marketplace: https://code.claude.com/docs/en/plugins/create-marketplace
- `${CLAUDE_PLUGIN_ROOT}` and where it resolves: https://code.claude.com/docs/en/plugins/manifest-reference#environment-variables

Notes:

- A plugin's top-level `bin/` directory is put on the Bash tool's PATH while the plugin is enabled, and claude.ai / Cowork do not install plugins with a top-level `bin/`. This repo keeps `bin/receipts.js` at the root because the npm CLI needs it. Claude Code CLI installs are unaffected.
- Marketplace entry `source: "./"` points at the marketplace root, which is the plugin root here.

## Agent Skills

- Overview and SKILL.md frontmatter rules: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview
  - `name`: max 64 chars, lowercase letters, numbers, hyphens; no XML tags; must not contain `anthropic` or `claude`
  - `description`: non-empty, max 1,024 chars, no XML tags, says what the skill does and when to use it

## Transcripts

- Where transcripts are stored, and the warning that the entry format is internal and can change: https://code.claude.com/docs/en/sessions#where-transcripts-are-stored
- Shape confirmed by inspecting a real transcript (Claude Code, Dec 2026):
  - One JSON object per line. Each assistant content block (`text`, `thinking`, `tool_use`) is written as its own line; blocks of one API message share `message.id`.
  - Tool results are `type: "user"` lines whose `message.content` is an array of `tool_result` blocks (`tool_use_id`, `content`, `is_error`).
  - System reminders and injected context are `type: "user"` lines with `isMeta: true`.
  - A typed prompt is `type: "user"`, not `isMeta`, with string content or `text` blocks; newer versions also set `origin.kind: "human"`.
  - Other entry types seen and skipped: `attachment`, `queue-operation`, `system`, `last-prompt`, `tools-used`, `api-request-route`, `atis-latch`, `summary`.

## Other agents

- OpenCode rules (AGENTS.md, `instructions` in opencode.json/jsonc): https://opencode.ai/docs/rules/
- Cursor project rules (`.cursor/rules/*.mdc`, `alwaysApply` frontmatter): https://cursor.com/docs/context/rules (served from https://docs.grok.com/build/agents-window/rules on 2026-12-11)

## GitHub Actions

- Node 20 is no longer available on GitHub Actions runners (final notice, 2026-09-23); maintainers are told to set `runs.using: node24`: https://github.blog/changelog/2026-09-24-node-20-is-no-longer-available-in-github-actions/
  - This is why `action.yml` uses `node24` instead of `node20`.
- `actions/checkout` and `actions/setup-node` were on v7 (checked 2026-12-11): https://github.com/actions/checkout/releases, https://github.com/actions/setup-node/releases

## npm

- `receipts` is taken on npm (v1.6.0 by another author, checked 2026-12-11), so this package is `@aijacob/receipts` with bin name `receipts`.
