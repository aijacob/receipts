// GitHub Action entry point. Reads only the event payload; no network calls.

import fs from 'node:fs';
import { lintPullRequest } from './pr.js';

function escapeData(s) {
  return String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function input(name, fallback) {
  const v = process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`];
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function summary(text) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  try {
    fs.appendFileSync(file, `${text}\n`);
  } catch {
    /* summary is optional */
  }
}

function main() {
  const mode = input('mode', 'strict').toLowerCase();
  const onlyBotsRaw = input('only-bots', 'true').toLowerCase();
  if (!['strict', 'warn'].includes(mode)) {
    console.log(`::error title=receipts::Input "mode" must be "strict" or "warn", got "${escapeData(mode)}".`);
    return 1;
  }
  if (!['true', 'false'].includes(onlyBotsRaw)) {
    console.log(`::error title=receipts::Input "only-bots" must be "true" or "false", got "${escapeData(onlyBotsRaw)}".`);
    return 1;
  }
  let event = {};
  try {
    event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH || '', 'utf8'));
  } catch {
    console.log('::warning title=receipts::Could not read the GitHub event payload; nothing to check.');
    return 0;
  }
  const r = lintPullRequest(event, { mode, onlyBots: onlyBotsRaw === 'true' });
  if (r.status === 'fail') {
    console.log(`::error title=receipts::${escapeData(r.message)}`);
    summary(`### receipts: failed\n\n${r.message}`);
    return 1;
  }
  if (r.status === 'warn') {
    console.log(`::warning title=receipts::${escapeData(r.message)}`);
    summary(`### receipts: warning\n\n${r.message}`);
    return 0;
  }
  console.log(`receipts: ${r.message}`);
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.log(`::error title=receipts::internal error: ${escapeData(e && e.message ? e.message : e)}`);
  process.exitCode = 1;
}
