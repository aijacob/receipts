// The decision: allow, block or warn, for one finished turn.

import { detectClaims, hasUnverifiedLabel } from './claims.js';
import { readTurn } from './transcript.js';
import { collectEvidence, compileExtraPatterns } from './evidence.js';

export const NO_PROOF_REASON =
  'receipts: you claimed success without proof. Run the verification command and show a Receipt, or mark it Unverified with the reason.';

const clip = (s, n = 160) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/**
 * Evaluate one turn.
 * @param {{
 *   input?: {stop_hook_active?: boolean, last_assistant_message?: string},
 *   transcript?: string,
 *   config: {mode: string, claimPhrases: string[], verifyPatterns: string[]},
 *   forceStrict?: boolean,
 * }} args
 * @returns {{
 *   decision: 'allow'|'block'|'warn',
 *   kind: string,
 *   reason: string,
 *   claims: {id: string, match: string, sentence: string}[],
 *   evidence: object[],
 *   fabricated: object[],
 *   exitMismatch: object[],
 *   warnings: string[],
 *   stats: {badLines: number, entries: number, textSource: string}
 * }}
 */
export function evaluate({ input = {}, transcript = '', config, forceStrict = false }) {
  const warnings = [];
  const base = {
    claims: [],
    evidence: [],
    fabricated: [],
    exitMismatch: [],
    outputMismatch: [],
    warnings,
    stats: { badLines: 0, entries: 0, textSource: 'none' },
  };
  const mode = forceStrict ? 'strict' : config.mode;

  if (input && input.stop_hook_active === true) {
    return { ...base, decision: 'allow', kind: 'stop-hook-active', reason: '' };
  }
  if (mode === 'off') {
    return { ...base, decision: 'allow', kind: 'off', reason: '' };
  }

  const turn = readTurn(transcript);
  base.stats.badLines = turn.badLines;
  base.stats.entries = turn.entries;

  let text = '';
  if (input && typeof input.last_assistant_message === 'string' && input.last_assistant_message.trim()) {
    text = input.last_assistant_message;
    base.stats.textSource = 'last_assistant_message';
  } else if (turn.finalText.trim()) {
    text = turn.finalText;
    base.stats.textSource = 'transcript';
  }

  const extra = compileExtraPatterns(config.verifyPatterns, warnings);
  const { runs, fabricated, exitMismatch, outputMismatch } = collectEvidence(turn, text, extra);
  const claims = detectClaims(text, { extraPhrases: config.claimPhrases });
  Object.assign(base, { claims, evidence: runs, fabricated, exitMismatch, outputMismatch });

  let decision = 'allow';
  let kind = 'no-claim';
  let reason = '';

  if (turn.entries === 0 && !turn.hasUserBoundary) {
    // No readable transcript: nothing to check against. Never accuse blind.
    if (claims.length > 0 || fabricated.length > 0) {
      warnings.push('transcript unavailable, so the claim could not be checked; allowing');
    }
    return { ...base, decision: 'allow', kind: 'no-transcript', reason: '' };
  }

  if (fabricated.length > 0) {
    const f = fabricated[0];
    decision = 'block';
    kind = 'fabricated';
    reason = `receipts: your Receipt cites "${clip(f.command)}", but that command was never run in this turn. Run it and paste the real output, or remove the Receipt and mark the claim Unverified.`;
  } else if (exitMismatch.length > 0) {
    const m = exitMismatch[0];
    decision = 'block';
    kind = 'exit-mismatch';
    reason = `receipts: your Receipt says "${clip(m.receipt.command)}" exited 0, but it failed (exit ${m.actualExit}). Report the failure as it is, fix it and rerun, or mark the claim Unverified.`;
  } else if (outputMismatch.length > 0) {
    const m = outputMismatch[0];
    decision = 'block';
    kind = 'output-mismatch';
    reason = `receipts: the output under your Receipt for "${clip(m.receipt.command)}" is not what the command printed (for example: "${clip(m.missing[0], 80)}"). Paste the real lines, copied verbatim.`;
  } else if (claims.length === 0) {
    kind = 'no-claim';
  } else if (hasUnverifiedLabel(text)) {
    kind = 'unverified';
  } else if (runs.length === 0) {
    decision = 'block';
    kind = 'no-proof';
    reason = `${NO_PROOF_REASON}\nClaim: "${clip(claims[0].match, 80)}" in "${clip(claims[0].sentence)}"`;
  } else {
    const last = runs[runs.length - 1];
    if (!last.ok) {
      decision = 'block';
      kind = 'failed-proof';
      const how =
        last.failure === 'output'
          ? `its output shows a failure ("${clip(last.failMarker, 60)}")`
          : `it exited ${last.exitCode}`;
      reason = `receipts: you claimed success, but the last verification command failed: "${clip(last.command)}", ${how}. Fix it and rerun, or say plainly that it is not done.`;
    } else {
      kind = 'proven';
    }
  }

  if (decision === 'block' && mode === 'warn') decision = 'warn';
  return { ...base, decision, kind, reason };
}

/**
 * Turn a result into what the hook prints, per the Claude Code Stop hook
 * contract: JSON on stdout with exit 0, or the reason on stderr with exit 2.
 * @param {ReturnType<typeof evaluate>} result
 * @param {'json'|'exit2'} blockWith
 * @returns {{stdout: string, stderr: string, exitCode: number}}
 */
export function hookOutput(result, blockWith = 'json') {
  if (result.decision === 'block') {
    if (blockWith === 'exit2') return { stdout: '', stderr: `${result.reason}\n`, exitCode: 2 };
    return { stdout: `${JSON.stringify({ decision: 'block', reason: result.reason })}\n`, stderr: '', exitCode: 0 };
  }
  if (result.decision === 'warn') {
    const msg = `receipts (warn mode): ${result.reason.replace(/^receipts:\s*/, '')}`;
    return { stdout: `${JSON.stringify({ systemMessage: msg })}\n`, stderr: '', exitCode: 0 };
  }
  return { stdout: '', stderr: '', exitCode: 0 };
}

/** Compact log entry. */
export function logEntry(result, extra = {}) {
  return {
    ts: new Date().toISOString(),
    decision: result.decision,
    kind: result.kind,
    claim: result.claims[0] ? clip(result.claims[0].match, 80) : null,
    claims: result.claims.length,
    evidence: result.evidence.slice(-5).map((e) => ({ command: clip(e.command, 120), type: e.type, exit: e.exitCode })),
    fabricated: result.fabricated.map((f) => clip(f.command, 120)),
    outputMismatch: (result.outputMismatch || []).map((m) => clip(m.receipt.command, 120)),
    ...extra,
  };
}
