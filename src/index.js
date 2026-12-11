export { detectClaims, stripForScan, hasUnverifiedLabel, CLAIM_PATTERNS } from './claims.js';
export { readTurn, isGenuineUser, resolveTranscriptPath } from './transcript.js';
export {
  DEFAULT_VERIFY_PATTERNS,
  classifyCommand,
  parseReceipts,
  matchReceipt,
  collectEvidence,
  normalizeCommand,
} from './evidence.js';
export { loadConfig, validateConfig, DEFAULTS, CONFIG_FILE } from './config.js';
export { evaluate, hookOutput, NO_PROOF_REASON } from './decide.js';
export { appendLog, readLog, logPath } from './log.js';
