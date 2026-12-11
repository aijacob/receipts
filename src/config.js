// Configuration: .receipts.json in the project root, plus RECEIPTS_MODE.
// Bad config never stops the hook: each bad field is reported as a warning
// and replaced by its default.

import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = '.receipts.json';
export const MODES = ['strict', 'warn', 'off'];
export const BLOCK_WITH = ['json', 'exit2'];

export const DEFAULTS = Object.freeze({
  mode: 'strict',
  blockWith: 'json',
  claimPhrases: [],
  verifyPatterns: [],
  log: true,
});

const KNOWN = new Set(['$schema', ...Object.keys(DEFAULTS)]);

/** @param {string} cwd @param {typeof path} [pathImpl] */
export function configPath(cwd, pathImpl = path) {
  return pathImpl.join(cwd, CONFIG_FILE);
}

/**
 * Validate a parsed config object.
 * @param {unknown} raw
 * @returns {{config: typeof DEFAULTS, warnings: string[]}}
 */
export function validateConfig(raw) {
  const warnings = [];
  const config = { ...DEFAULTS, claimPhrases: [], verifyPatterns: [] };
  if (raw === undefined || raw === null) return { config, warnings };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push(`${CONFIG_FILE} must be a JSON object; using defaults`);
    return { config, warnings };
  }
  for (const key of Object.keys(raw)) {
    if (!KNOWN.has(key)) warnings.push(`${CONFIG_FILE}: unknown key "${key}" ignored`);
  }
  if ('mode' in raw) {
    if (MODES.includes(raw.mode)) config.mode = raw.mode;
    else warnings.push(`${CONFIG_FILE}: mode must be one of ${MODES.join(', ')}; using "${DEFAULTS.mode}"`);
  }
  if ('blockWith' in raw) {
    if (BLOCK_WITH.includes(raw.blockWith)) config.blockWith = raw.blockWith;
    else warnings.push(`${CONFIG_FILE}: blockWith must be "json" or "exit2"; using "json"`);
  }
  for (const key of ['claimPhrases', 'verifyPatterns']) {
    if (!(key in raw)) continue;
    const v = raw[key];
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
      config[key] = v.filter((x) => x.trim()).slice(0, 200);
    } else {
      warnings.push(`${CONFIG_FILE}: ${key} must be an array of strings; ignored`);
    }
  }
  if ('log' in raw) {
    if (typeof raw.log === 'boolean') config.log = raw.log;
    else warnings.push(`${CONFIG_FILE}: log must be true or false; using true`);
  }
  return { config, warnings };
}

/**
 * Load config from disk and the environment.
 * @param {string} cwd
 * @param {Record<string, string|undefined>} [env]
 * @param {{readFile?: (p: string) => string, pathImpl?: typeof path}} [io]
 */
export function loadConfig(cwd, env = process.env, io = {}) {
  const readFile = io.readFile || ((p) => fs.readFileSync(p, 'utf8'));
  const pathImpl = io.pathImpl || path;
  let raw;
  const warnings = [];
  if (cwd) {
    const p = configPath(cwd, pathImpl);
    let text = null;
    try {
      text = readFile(p);
    } catch {
      text = null; // no config file is normal
    }
    if (text !== null) {
      try {
        raw = JSON.parse(String(text).replace(/^﻿/, ''));
      } catch {
        warnings.push(`${CONFIG_FILE} is not valid JSON; using defaults`);
      }
    }
  }
  const result = validateConfig(raw);
  result.warnings.unshift(...warnings);
  const envMode = env && typeof env.RECEIPTS_MODE === 'string' ? env.RECEIPTS_MODE.trim().toLowerCase() : '';
  if (envMode) {
    if (MODES.includes(envMode)) result.config.mode = envMode;
    else result.warnings.push(`RECEIPTS_MODE must be one of ${MODES.join(', ')}; ignored`);
  }
  return result;
}
