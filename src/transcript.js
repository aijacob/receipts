// Defensive reader for Claude Code session transcripts (.jsonl).
//
// The entry format is internal to Claude Code and changes between versions,
// so every access is guarded: unknown entry types are skipped, corrupted
// lines are counted and skipped, and nothing here throws on bad input.

import path from 'node:path';
import os from 'node:os';

const ROLE_HINT = /"type"\s*:\s*"(?:user|assistant)"/;
const SHELL_TOOL_RE = /^(?:bash|powershell|shell|sh|zsh|terminal|exec|run_?command|execute_?command|local_shell)$/i;

/**
 * Expand a leading "~" and resolve a transcript path.
 * @param {string} p
 * @param {string} [home]
 * @param {typeof path} [pathImpl] pass path.win32 / path.posix in tests
 */
export function resolveTranscriptPath(p, home = os.homedir(), pathImpl = path) {
  if (typeof p !== 'string' || !p) return '';
  let out = p;
  if (out === '~') out = home;
  else if (out.startsWith('~/') || out.startsWith('~\\')) out = pathImpl.join(home, out.slice(2));
  return pathImpl.normalize(out);
}

function safeParse(line) {
  try {
    const v = JSON.parse(line);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

function contentBlocks(entry) {
  const c = entry && entry.message && entry.message.content;
  if (Array.isArray(c)) return c.filter((b) => b && typeof b === 'object');
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return [];
}

/**
 * A message the human typed, as opposed to a tool_result that is stored with
 * role "user", or injected meta context (system reminders).
 */
export function isGenuineUser(entry) {
  if (!entry || entry.type !== 'user') return false;
  if (entry.isMeta || entry.isSidechain || entry.isCompactSummary) return false;
  if (entry.toolUseResult !== undefined) return false;
  const msg = entry.message;
  if (!msg || (msg.role && msg.role !== 'user')) return false;
  const blocks = contentBlocks(entry);
  if (blocks.length === 0) return false;
  if (blocks.some((b) => b.type === 'tool_result')) return false;
  return blocks.some((b) => (b.type === 'text' && typeof b.text === 'string') || b.type === 'image');
}

function resultText(block) {
  const c = block.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    return c
      .map((x) => (x && typeof x === 'object' && typeof x.text === 'string' ? x.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

const NOT_RUN_RE =
  /^\s*(?:\w+ did not run\b|The user doesn['’]t want to proceed|Permission to use \w+ (?:was|has been) denied|.*\bwas blocked by (?:a )?(?:hook|policy)\b|<tool_use_error>)/i;

function commandOf(name, input) {
  if (!input || typeof input !== 'object') return null;
  if (typeof input.command === 'string' && (SHELL_TOOL_RE.test(name) || /shell|bash|terminal|command/i.test(name))) {
    return input.command;
  }
  if (Array.isArray(input.command) && input.command.every((x) => typeof x === 'string') && SHELL_TOOL_RE.test(name)) {
    return input.command.join(' ');
  }
  if (typeof input.cmd === 'string' && /shell|bash|terminal|exec|command/i.test(name)) return input.cmd;
  return null;
}

function inputSummary(input) {
  try {
    const s = JSON.stringify(input);
    return typeof s === 'string' ? s.slice(0, 4000) : '';
  } catch {
    return '';
  }
}

/**
 * Parse the current turn: everything after the last genuine user message.
 * @param {string} raw full transcript text
 * @returns {{
 *   toolUses: {id: string, name: string, command: string|null, input: string, background: boolean, result: null|{text: string, isError: boolean, exitCode: number|null, ran: boolean}}[],
 *   finalText: string,
 *   turnText: string,
 *   hasUserBoundary: boolean,
 *   badLines: number,
 *   entries: number
 * }}
 */
export function readTurn(raw) {
  const empty = { toolUses: [], finalText: '', turnText: '', hasUserBoundary: false, badLines: 0, entries: 0 };
  if (typeof raw !== 'string' || raw.length === 0) return empty;
  const lines = raw.split('\n');
  const turn = [];
  let badLines = 0;
  let hasUserBoundary = false;
  // Walk backwards so that only the current turn is parsed.
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!ROLE_HINT.test(line)) {
      if (line[0] !== '{') badLines += 1;
      continue;
    }
    const entry = safeParse(line);
    if (!entry) {
      badLines += 1;
      continue;
    }
    if (isGenuineUser(entry)) {
      hasUserBoundary = true;
      break;
    }
    if (entry.isSidechain) continue;
    turn.push(entry);
  }
  turn.reverse();

  const toolUses = [];
  const byId = new Map();
  const textChunks = [];
  let trailing = [];
  for (const entry of turn) {
    const blocks = contentBlocks(entry);
    if (entry.type === 'assistant') {
      for (const b of blocks) {
        if (b.type === 'text' && typeof b.text === 'string') {
          textChunks.push(b.text);
          trailing.push(b.text);
        } else if (b.type === 'tool_use') {
          trailing = [];
          const name = typeof b.name === 'string' ? b.name : '';
          const t = {
            id: typeof b.id === 'string' ? b.id : '',
            name,
            command: commandOf(name, b.input),
            input: inputSummary(b.input),
            background: !!(b.input && typeof b.input === 'object' && b.input.run_in_background === true),
            result: null,
          };
          toolUses.push(t);
          if (t.id) byId.set(t.id, t);
        }
      }
    } else if (entry.type === 'user') {
      for (const b of blocks) {
        if (b.type !== 'tool_result') continue;
        const t = byId.get(b.tool_use_id);
        if (!t) continue;
        const text = resultText(b);
        const isError = b.is_error === true;
        const m = text.slice(0, 300).match(/\bexit(?:ed with)?\s+code[:\s]+(-?\d+)/i);
        let exitCode = m ? Number(m[1]) : null;
        if (exitCode === null) exitCode = isError ? 1 : 0;
        const ran = !(isError && NOT_RUN_RE.test(text));
        t.result = { text, isError, exitCode, ran };
      }
    }
  }
  return {
    toolUses,
    finalText: trailing.join('\n\n'),
    turnText: textChunks.join('\n\n'),
    hasUserBoundary,
    badLines,
    entries: turn.length,
  };
}
