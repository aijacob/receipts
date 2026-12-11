#!/usr/bin/env node
import { run } from '../src/cli.js';

try {
  process.exitCode = run(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`receipts: ${e && e.message ? e.message : e}\n`);
  process.exitCode = 1;
}
