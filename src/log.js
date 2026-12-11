// Local decision log: .receipts/log.jsonl in the project, capped in lines.
// Nothing leaves the machine.

import fs from 'node:fs';
import path from 'node:path';

export const LOG_DIR = '.receipts';
export const LOG_FILE = 'log.jsonl';
export const MAX_LINES = 1000;

/** @param {string} cwd @param {typeof path} [pathImpl] */
export function logPath(cwd, pathImpl = path) {
  return pathImpl.join(cwd, LOG_DIR, LOG_FILE);
}

/**
 * Append one entry, keeping at most `max` lines. Never throws.
 * @returns {boolean} true when written
 */
export function appendLog(cwd, entry, max = MAX_LINES) {
  try {
    if (!cwd) return false;
    const file = logPath(cwd);
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true });
    // Keep the log out of git in every project, with or without `receipts init`.
    const ignore = path.join(dir, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# Created by receipts. Local decision log, not for commits.\n*\n');
    const line = JSON.stringify(entry);
    let existing = '';
    try {
      existing = fs.readFileSync(file, 'utf8');
    } catch {
      existing = '';
    }
    const lines = existing.split(/\r?\n/).filter(Boolean);
    if (lines.length + 1 > max) {
      const kept = lines.slice(lines.length - (max - 1));
      kept.push(line);
      fs.writeFileSync(file, kept.join('\n') + '\n');
    } else {
      fs.appendFileSync(file, line + '\n');
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Read log entries, skipping corrupted lines.
 * @returns {object[]}
 */
export function readLog(cwd) {
  let text = '';
  try {
    text = fs.readFileSync(logPath(cwd), 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (v && typeof v === 'object') out.push(v);
    } catch {
      /* skip */
    }
  }
  return out;
}
