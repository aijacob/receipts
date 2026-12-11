// Pure logic for the GitHub Action: lint a pull request body.

import { detectClaims } from '../src/claims.js';

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

/**
 * Split out the "## Receipts" section (heading level 2 or 3).
 * @param {string} body
 * @returns {{section: string|null, rest: string}}
 */
export function splitReceiptsSection(body) {
  const lines = String(body || '').split(/\r?\n/);
  let start = -1;
  let level = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    if (fence) continue;
    const m = lines[i].match(HEADING_RE);
    if (m && m[1].length >= 2 && m[1].length <= 3 && /^receipts\b/i.test(m[2])) {
      start = i;
      level = m[1].length;
      break;
    }
  }
  if (start < 0) return { section: null, rest: lines.join('\n') };
  let end = lines.length;
  fence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    if (fence) continue;
    const m = lines[i].match(HEADING_RE);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return {
    section: lines.slice(start + 1, end).join('\n'),
    rest: lines.slice(0, start).concat(lines.slice(end)).join('\n'),
  };
}

/**
 * A section is valid when it has at least one command plus output:
 * a fenced block with 2+ non-empty lines, a "Receipt:" line followed by output,
 * or a "$ command" line followed by output.
 */
export function sectionHasProof(section) {
  if (!section) return false;
  const lines = section.split(/\r?\n/);
  let inFence = false;
  let fenceLines = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      if (inFence && fenceLines >= 2) return true;
      inFence = !inFence;
      fenceLines = 0;
      continue;
    }
    if (inFence) {
      if (line.trim()) fenceLines += 1;
      continue;
    }
    if (/^\s*(?:[-*]\s*)?\**\s*receipt\s*:.*\|/i.test(line) || /^\s*\$\s+\S/.test(line)) {
      const next = lines.slice(i + 1).find((l) => l.trim());
      if (next && !/^\s*(```|~~~|#)/.test(next)) return true;
      if (next && /^\s*(```|~~~)/.test(next)) continue;
    }
  }
  return false;
}

export function isBotPR(pr) {
  if (!pr) return false;
  const user = pr.user || {};
  const login = typeof user.login === 'string' ? user.login : '';
  const labels = Array.isArray(pr.labels) ? pr.labels.map((l) => (l && typeof l.name === 'string' ? l.name.toLowerCase() : '')) : [];
  return user.type === 'Bot' || /\[bot\]$/i.test(login) || labels.includes('ai-generated');
}

/**
 * @param {object} event GitHub event payload
 * @param {{mode: 'strict'|'warn', onlyBots: boolean}} opts
 * @returns {{status: 'skip'|'pass'|'fail'|'warn', message: string, claims: object[]}}
 */
export function lintPullRequest(event, opts) {
  const pr = event && event.pull_request;
  if (!pr) return { status: 'skip', message: 'Not a pull_request event; nothing to check.', claims: [] };
  if (opts.onlyBots && !isBotPR(pr)) {
    return { status: 'skip', message: 'PR is not from a bot and has no "ai-generated" label; skipped (only-bots: true).', claims: [] };
  }
  const body = String(pr.body || '').replace(/<!--[\s\S]*?-->/g, '');
  const { section, rest } = splitReceiptsSection(body);
  const claims = detectClaims(rest);
  if (claims.length === 0) return { status: 'pass', message: 'No success claims in the PR description.', claims };
  if (sectionHasProof(section)) {
    return { status: 'pass', message: `Success claim backed by a "## Receipts" section (${claims.length} claim(s)).`, claims };
  }
  const why = section === null ? 'has no "## Receipts" section' : 'has a "## Receipts" section without a command and its output';
  const message = `PR description claims success ("${claims[0].match}") but ${why}. Add "## Receipts" with at least one command and its real output (a fenced block, or "Receipt: <type> | <command> | exit <code>" followed by output).`;
  return { status: opts.mode === 'warn' ? 'warn' : 'fail', message, claims };
}
