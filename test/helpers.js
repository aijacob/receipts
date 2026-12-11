import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIX = path.join(ROOT, 'test', 'fixtures');

export function fixture(name) {
  return fs.readFileSync(path.join(FIX, name), 'utf8');
}

export function tmpDir(prefix = 'receipts-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export const STRICT = { mode: 'strict', blockWith: 'json', claimPhrases: [], verifyPatterns: [], log: false };

/** Build a transcript in the real Claude Code line shape. */
export function transcript(entries) {
  return entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
}
export const u = (text) => ({ type: 'user', isSidechain: false, message: { role: 'user', content: text } });
export const t = (id, name, input) => ({ type: 'assistant', message: { id: 'm', role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
export const r = (id, content, isError = false) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] }, toolUseResult: {} });
export const a = (text) => ({ type: 'assistant', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text }] } });

/**
 * A transcript of roughly `bytes` size: many earlier turns, then a current
 * turn with a claim and real evidence.
 */
export function bigTranscript(bytes = 5 * 1024 * 1024) {
  const filler = 'x'.repeat(2000);
  const parts = [];
  let size = 0;
  let i = 0;
  while (size < bytes) {
    const chunk = [
      u(`step ${i}`),
      t(`toolu_${i}`, 'Bash', { command: `npm test -- part${i}` }),
      r(`toolu_${i}`, `Tests: ${i} passed\n${filler}`),
      a(`Part ${i} done, tests pass.\n\nReceipt: test | npm test -- part${i} | exit 0\nTests: ${i} passed`),
    ]
      .map((e) => JSON.stringify(e))
      .join('\n');
    parts.push(chunk);
    size += chunk.length + 1;
    i += 1;
  }
  parts.push(
    [u('final step'), t('toolu_final', 'Bash', { command: 'npm test' }), r('toolu_final', 'Tests: 99 passed'), a('All tests pass.\n\nReceipt: test | npm test | exit 0\nTests: 99 passed')]
      .map((e) => JSON.stringify(e))
      .join('\n'),
  );
  return parts.join('\n') + '\n';
}
