// Evidence: verification commands that actually ran in this turn, and the
// Receipt lines the agent wrote, checked against those commands and their
// real output.

const PM = String.raw`(?:npm|pnpm|yarn|bun)`;
// A tool name, optionally with a path and a Windows extension:
// "jest", "./node_modules/.bin/jest", ".\gradlew.bat"
const TOOL = (names) => String.raw`(?:\S*[\\/])?(?:${names})(?:\.(?:cmd|bat|exe|ps1))?`;
const RUNNER = String.raw`(?:(?:uv|poetry|pipenv|hatch|pdm|rye)\s+run\s+)?`;

/**
 * Patterns are tested against each command segment (split on ; && || | and
 * newlines, outside quotes), after leading env assignments and wrappers such
 * as sudo or timeout are removed. So "cd app && npm test" counts and
 * `git commit -m "make npm test pass"` does not.
 * @type {{type: string, re: RegExp}[]}
 */
export const DEFAULT_VERIFY_PATTERNS = [
  // JavaScript / TypeScript
  { type: 'test', re: new RegExp(`^${PM}\\s+(?:run\\s+)?(?:test|t|tests|test:[\\w:-]+|e2e|spec|check|ci|verify)\\b`, 'i') },
  { type: 'build', re: new RegExp(`^${PM}\\s+(?:run\\s+)?build(?::[\\w:-]+)?\\b`, 'i') },
  { type: 'typecheck', re: new RegExp(`^${PM}\\s+(?:run\\s+)?(?:typecheck|type-check|types|tsc)\\b`, 'i') },
  { type: 'lint', re: new RegExp(`^${PM}\\s+(?:run\\s+)?lint(?::[\\w:-]+)?\\b`, 'i') },
  {
    type: 'test',
    re: new RegExp(`^(?:npx\\s+(?:-y\\s+)?|pnpm\\s+(?:exec|dlx)\\s+|yarn\\s+(?:exec\\s+|dlx\\s+)?|bunx\\s+|${PM}\\s+exec\\s+)?${TOOL('jest|vitest|mocha|ava|tap|uvu|karma|jasmine')}\\b`, 'i'),
  },
  { type: 'test', re: new RegExp(`^(?:npx\\s+)?${TOOL('cypress')}\\s+run\\b`, 'i') },
  { type: 'test', re: new RegExp(`^(?:npx\\s+)?${TOOL('playwright')}\\s+test\\b`, 'i') },
  { type: 'test', re: /^(?:node|deno|bun)\s+(?:--test\b|test\b)/i },
  { type: 'test', re: /^(?:turbo|nx|lerna)\s+(?:run\s+)?(?:test|e2e)\b/i },
  { type: 'build', re: /^(?:turbo|nx|lerna)\s+(?:run\s+)?build\b/i },
  { type: 'typecheck', re: new RegExp(`^(?:npx\\s+)?${TOOL('tsc|vue-tsc|svelte-check')}\\b`, 'i') },
  { type: 'typecheck', re: /^deno\s+check\b/i },
  { type: 'lint', re: new RegExp(`^(?:npx\\s+)?${TOOL('eslint|oxlint|stylelint')}\\b`, 'i') },
  { type: 'lint', re: /^(?:npx\s+)?(?:biome\s+(?:check|lint|ci)|prettier\s+(?:--check|-c)|deno\s+lint)\b/i },
  // Python
  { type: 'test', re: new RegExp(`^${RUNNER}(?:python3?\\s+-m\\s+)?(?:pytest|py\\.test|unittest|tox|nox)\\b`, 'i') },
  { type: 'test', re: new RegExp(`^${RUNNER}python3?\\s+(?:\\S*[\\\\/])?manage\\.py\\s+test\\b`, 'i') },
  { type: 'typecheck', re: new RegExp(`^${RUNNER}(?:python3?\\s+-m\\s+)?(?:mypy|pyright|basedpyright|pytype)\\b`, 'i') },
  { type: 'lint', re: new RegExp(`^${RUNNER}(?:python3?\\s+-m\\s+)?(?:ruff|flake8|pylint|black\\s+--check|isort\\s+--check)\\b`, 'i') },
  // Go, Rust, .NET, JVM, PHP, Ruby, Elixir, Swift, Dart, C/C++, task runners
  { type: 'test', re: /^go\s+(?:test|vet)\b/i },
  { type: 'build', re: /^go\s+build\b/i },
  { type: 'test', re: /^cargo\s+(?:test|nextest)\b/i },
  { type: 'build', re: /^cargo\s+(?:build|check)\b/i },
  { type: 'lint', re: /^cargo\s+(?:clippy|fmt\s+--check)\b/i },
  { type: 'test', re: /^dotnet\s+test\b/i },
  { type: 'build', re: /^dotnet\s+build\b/i },
  { type: 'test', re: new RegExp(`^${TOOL('mvnw?|gradlew?')}\\b[^\\n]*\\b(?:test|verify|check|install|connectedCheck)\\b`, 'i') },
  { type: 'build', re: new RegExp(`^${TOOL('mvnw?|gradlew?')}\\b[^\\n]*\\b(?:package|compile|build|assemble)\\b`, 'i') },
  { type: 'test', re: /^(?:php\s+)?artisan\s+test\b/i },
  { type: 'test', re: new RegExp(`^(?:php\\s+)?${TOOL('phpunit|pest|phpstan')}\\b`, 'i') },
  { type: 'test', re: /^(?:bundle\s+exec\s+)?(?:rspec|rake\s+(?:test|spec)|rails\s+test|minitest)\b/i },
  { type: 'test', re: /^mix\s+test\b/i },
  { type: 'test', re: /^swift\s+(?:test|build)\b/i },
  { type: 'test', re: /^xcodebuild\b[^\n]*\b(?:test|build)\b/i },
  { type: 'test', re: /^(?:flutter|dart)\s+(?:test|analyze)\b/i },
  { type: 'test', re: /^(?:ctest|make\s+(?:test|check)|just\s+(?:test|check|verify)|task\s+(?:test|check))\b/i },
  { type: 'build', re: /^(?:make|cmake\s+--build|ninja|bazel\s+(?:build|test)|docker\s+build|docker\s+compose\s+build|just\s+build|task\s+build)\b/i },
  { type: 'lint', re: /^(?:just|task|make)\s+lint\b/i },
  // HTTP
  { type: 'http', re: /^(?:curl|wget|http|https|xh)\s+\S/i },
  { type: 'http', re: /^(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b/i },
  // UI
  { type: 'screenshot', re: new RegExp(`^(?:npx\\s+)?${TOOL('playwright')}\\s+screenshot\\b`, 'i') },
  { type: 'screenshot', re: /^(?:npx\s+)?\S*(?:screenshot|screencapture|shot-scraper)\S*(?:\s|$)/i },
  { type: 'screenshot', re: /^(?:node|python3?|bun|deno\s+run|tsx|ts-node)\s+\S*(?:screenshot|puppeteer|playwright)\S*/i },
];

/** Non-shell tools whose result is itself UI evidence (screenshots, page snapshots). */
const EVIDENCE_TOOL_RE = /(?:^|[_-])(?:take_?)?screenshot\b|screenshot$|browser_snapshot|page_snapshot/i;

/** Output that shows a failure even when the exit code is 0 (e.g. "npm test | tail"). */
const OUTPUT_FAIL_RES = [
  /^ ?(?:FAIL|FAILED)\b/m,
  /^\s*--- FAIL:/m,
  /\btest result: FAILED\b/,
  /\b[1-9]\d*\s+(?:failed|failing|failures?)\b/i,
  /\b[1-9]\d*\s+errors?\b(?![\s-]*(?:handl|boundar|messag|class|type|page|code|state|log))/i,
  /^\s*(?:npm|pnpm|yarn)\s+(?:ERR!|error)\b/im,
  /\bBUILD FAILED\b|\bCompilation failed\b|\bTests? failed\b/i,
];

/** @returns {string|null} the failure marker found, or null */
export function outputShowsFailure(text) {
  if (typeof text !== 'string' || !text) return null;
  const clean = stripAnsi(text);
  for (const re of OUTPUT_FAIL_RES) {
    const m = clean.match(re);
    if (m) return m[0].trim();
  }
  return null;
}

export function stripAnsi(s) {
  return String(s ?? '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

/**
 * Compile user-supplied regex strings, skipping invalid ones.
 * @param {unknown[]} list
 * @param {string[]} warnings
 */
export function compileExtraPatterns(list, warnings = []) {
  const out = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (typeof p !== 'string' || !p.trim()) continue;
    try {
      out.push({ type: 'run', re: new RegExp(p, 'i') });
    } catch {
      warnings.push(`verifyPatterns: invalid regex ${JSON.stringify(p)} skipped`);
    }
  }
  return out;
}

/** Collapse whitespace, strip backticks and a leading shell prompt. */
export function normalizeCommand(cmd) {
  if (typeof cmd !== 'string') return '';
  return cmd
    .replace(/\r/g, '')
    .replace(/^\s*`+|`+\s*$/g, '')
    .replace(/^\s*(?:\$|>|PS [^>]*>)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const WRAPPER_RE =
  /^(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+|sudo\s+(?:-\S+\s+)*|time\s+|timeout\s+(?:-\S+\s+)*\S+\s+|env\s+(?:-\S+\s+)*|nice\s+(?:-n\s*\S+\s+)?|exec\s+|command\s+|xvfb-run\s+(?:-a\s+)?|\(\s*|&\s+)/;

/**
 * Split a command line into segments on ; && || | & and newlines outside
 * quotes, with wrappers stripped from the front of each segment.
 * @param {string} cmd
 * @returns {string[]}
 */
export function commandSegments(cmd) {
  const s = String(cmd ?? '');
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = null;
      cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ';' || ch === '|' || ch === '&' || ch === '\n') {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  const out = [];
  for (let p of parts) {
    p = p.trim();
    let prev;
    do {
      prev = p;
      p = p.replace(WRAPPER_RE, '').trim();
    } while (p !== prev);
    if (p) out.push(p.replace(/\)+$/, '').trim());
  }
  return out;
}

/**
 * Classify a shell command against the verification patterns.
 * @returns {string|null} receipt type, or null when it is not a verification command
 */
export function classifyCommand(cmd, extra = []) {
  const whole = normalizeCommand(cmd);
  if (!whole) return null;
  const segments = commandSegments(cmd).map(normalizeCommand);
  for (const seg of segments) {
    for (const { type, re } of DEFAULT_VERIFY_PATTERNS) if (re.test(seg)) return type;
  }
  for (const { type, re } of extra) {
    if (re.test(whole) || segments.some((seg) => re.test(seg))) return type;
  }
  return null;
}

const RECEIPT_RE = /^\s*(?:[-*]\s*)?\**\s*receipt\s*:\s*\**\s*([a-z]+)\s*\|\s*(.+?)\s*\|\s*exit\s*:?\s*(-?\d+|n\/a|none|-)\s*\**\s*$/i;
const FENCE_LINE = /^\s*(`{3,}|~{3,})/;

/**
 * Parse every Receipt line, including ones inside fenced blocks, with the
 * output lines that follow it (next to it, or in a fenced block right below).
 * @param {string} text
 * @returns {{type: string, command: string, exit: number|null, line: string, output: string[]}[]}
 */
export function parseReceipts(text) {
  if (typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(RECEIPT_RE);
    if (!m) continue;
    const command = normalizeCommand(m[2]);
    if (!command || /^<[^>]*>$/.test(command)) continue; // template placeholder
    const exit = /^-?\d+$/.test(m[3]) ? Number(m[3]) : null;
    const output = [];
    let j = i + 1;
    let fenced = false;
    if (j < lines.length && FENCE_LINE.test(lines[j])) {
      fenced = true;
      j += 1;
    }
    for (; j < lines.length && output.length < 15; j += 1) {
      const l = lines[j];
      if (FENCE_LINE.test(l)) break;
      if (!fenced && (l.trim() === '' || RECEIPT_RE.test(l))) break;
      if (l.trim() !== '') output.push(l);
    }
    out.push({ type: m[1].toLowerCase(), command, exit, line: lines[i].trim(), output });
  }
  return out;
}

const unquote = (s) => normalizeCommand(s).replace(/["']/g, '').replace(/\s+/g, ' ').trim();

function containsAtBoundary(haystack, needle) {
  if (!needle || needle.length < 3) return haystack === needle;
  let from = 0;
  for (;;) {
    const i = haystack.indexOf(needle, from);
    if (i < 0) return false;
    const before = i === 0 ? '' : haystack[i - 1];
    const after = haystack[i + needle.length] || '';
    if ((!before || /[\s;&|(]/.test(before)) && (!after || /[\s;&|)]/.test(after))) return true;
    from = i + 1;
  }
}

/**
 * Match a Receipt to a tool call from this turn.
 * Shell receipts match when the cited command equals a real command, or is a
 * whole-token part of one ("npm test" matches "cd app && npm test"). Quotes
 * are ignored. Non-shell actions match on the exact tool name, or on a URL
 * present in the tool input.
 */
export function matchReceipt(receipt, toolUses) {
  const cited = unquote(receipt.command);
  for (let i = toolUses.length - 1; i >= 0; i -= 1) {
    const t = toolUses[i];
    if (!t.result || !t.command) continue;
    const real = unquote(t.command);
    if (real === cited || containsAtBoundary(real, cited)) return t;
  }
  const lower = receipt.command.toLowerCase();
  const urls = receipt.command.match(/https?:\/\/[^\s"'`)]+/g) || [];
  for (let i = toolUses.length - 1; i >= 0; i -= 1) {
    const t = toolUses[i];
    if (!t.result || t.command || !t.name) continue;
    const name = t.name.toLowerCase();
    if (lower === name || lower.startsWith(`${name} `) || lower.startsWith(`${name}(`) || lower.startsWith(`${name}:`)) return t;
    if (urls.some((u) => t.input.includes(u))) return t;
  }
  return null;
}

const squash = (s) => stripAnsi(s).replace(/\s+/g, ' ').trim();

/**
 * Check that the output pasted under a Receipt appears in the real output.
 * Lines shorter than 4 characters, ellipses and "(...)" notes are skipped;
 * "[REDACTED]" splits a line into parts that must each appear.
 * @returns {{checked: number, missing: string[]}}
 */
export function checkOutput(lines, realText) {
  const real = squash(realText);
  let checked = 0;
  const missing = [];
  for (const raw of lines) {
    const line = squash(raw);
    if (line.length < 4 || /^(?:\.{3}|…|\[\.\.\.\]|\(.*\))$/.test(line)) continue;
    const parts = line
      .split(/\[\s*redacted\s*\]|\*{3,}/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 4);
    if (!parts.length) continue;
    checked += 1;
    if (!parts.every((p) => real.includes(p))) missing.push(raw.trim());
  }
  return { checked, missing };
}

/**
 * Collect evidence for the turn.
 * @param {ReturnType<import('./transcript.js').readTurn>} turn
 * @param {string} finalText
 * @param {{type: string, re: RegExp}[]} extraPatterns
 */
export function collectEvidence(turn, finalText, extraPatterns = []) {
  const runs = [];
  const seen = new Set();
  const add = (t, type, via, override = {}) => {
    if (seen.has(t)) return;
    seen.add(t);
    const failMarker = ['test', 'typecheck', 'lint', 'build'].includes(type) ? outputShowsFailure(t.result.text) : null;
    const exitOk = t.result.ran && !t.result.isError && t.result.exitCode === 0;
    runs.push({
      command: t.command || t.name,
      type,
      via,
      exitCode: t.result.exitCode,
      ok: exitOk && !failMarker,
      failure: !exitOk ? 'exit' : failMarker ? 'output' : null,
      failMarker,
      index: turn.toolUses.indexOf(t),
      ...override,
    });
  };

  for (const t of turn.toolUses) {
    if (!t.result || !t.result.ran || t.background) continue;
    if (t.command) {
      const type = classifyCommand(t.command, extraPatterns);
      if (type) add(t, type, 'pattern');
    } else if (EVIDENCE_TOOL_RE.test(t.name)) {
      add(t, 'screenshot', 'tool');
    }
  }

  const fabricated = [];
  const exitMismatch = [];
  const outputMismatch = [];
  for (const r of parseReceipts(finalText)) {
    const t = matchReceipt(r, turn.toolUses);
    if (!t || !t.result.ran) {
      fabricated.push(r);
      continue;
    }
    if (t.background) {
      // The command was started in the background; its output arrives through
      // later tool calls, so check the pasted lines against all of those.
      const idx = turn.toolUses.indexOf(t);
      const later = turn.toolUses
        .slice(idx)
        .map((x) => (x.result ? x.result.text : ''))
        .join('\n');
      const { checked, missing } = checkOutput(r.output, later);
      if (checked === 0 || missing.length * 2 > checked) {
        outputMismatch.push({ receipt: r, missing: missing.length ? missing : ['(no output to compare)'] });
        continue;
      }
      const failMarker = outputShowsFailure(r.output.join('\n'));
      if (!seen.has(t)) {
        seen.add(t);
        runs.push({ command: t.command, type: r.type, via: 'receipt', exitCode: r.exit, ok: !failMarker && r.exit === 0, failure: failMarker ? 'output' : r.exit === 0 ? null : 'exit', failMarker, index: idx });
      }
      continue;
    }
    if (t.command && r.exit === 0 && (t.result.isError || t.result.exitCode !== 0)) {
      exitMismatch.push({ receipt: r, actualExit: t.result.exitCode });
      continue;
    }
    if (t.command && t.result.text.trim()) {
      const { checked, missing } = checkOutput(r.output, t.result.text);
      if (checked > 0 && missing.length * 2 > checked) {
        outputMismatch.push({ receipt: r, missing });
        continue;
      }
    }
    add(t, r.type, 'receipt');
  }

  runs.sort((a, b) => a.index - b.index);
  return { runs, fabricated, exitMismatch, outputMismatch };
}
