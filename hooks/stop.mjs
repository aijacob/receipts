#!/usr/bin/env node
// receipts Stop hook for Claude Code.
// Contract (https://code.claude.com/docs/en/hooks#stop-decision-control):
//   allow -> exit 0, no output
//   block -> {"decision":"block","reason":"..."} on stdout, exit 0
//            (or reason on stderr + exit 2 when blockWith is "exit2")
//   warn  -> {"systemMessage":"..."} on stdout, exit 0
// Any internal error -> one-line warning on stderr, exit 0 (allow).

import { readFileSync } from 'node:fs';

function fail(err) {
  const msg = err && err.message ? err.message : String(err);
  try {
    process.stderr.write(`receipts: internal error, allowing stop (${msg.split('\n')[0].slice(0, 200)})\n`);
  } catch {
    /* nothing left to do */
  }
  process.exitCode = 0;
}

// Read all of stdin as a stream. readFileSync(0) is not safe here: on a pipe
// whose writer has not flushed yet it throws EAGAIN, which would silently
// look like empty input.
function readStdin(limitMs = 5000) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    let data = '';
    const done = () => {
      clearTimeout(timer);
      try {
        process.stdin.destroy();
      } catch {
        /* already closed */
      }
      resolve(data);
    };
    const timer = setTimeout(done, limitMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', done);
    process.stdin.on('error', done);
  });
}

async function main() {
  const raw = await readStdin();
  let input = {};
  if (raw.trim()) {
    try {
      input = JSON.parse(raw);
    } catch {
      fail(new Error('hook input is not valid JSON'));
      return;
    }
  }
  if (!input || typeof input !== 'object') input = {};
  // Checked before anything else is loaded: never block twice in a row.
  if (input.stop_hook_active === true) return;

  const [{ loadConfig }, { evaluate, hookOutput, logEntry }, { appendLog }, { resolveTranscriptPath }] =
    await Promise.all([
      import('../src/config.js'),
      import('../src/decide.js'),
      import('../src/log.js'),
      import('../src/transcript.js'),
    ]);

  // Config and log live at the project root. Claude Code exports
  // CLAUDE_PROJECT_DIR to hooks; input.cwd can be a subdirectory after a cd.
  const cwd =
    (process.env.CLAUDE_PROJECT_DIR && process.env.CLAUDE_PROJECT_DIR.trim()) ||
    (typeof input.cwd === 'string' && input.cwd) ||
    process.cwd();
  const { config, warnings } = loadConfig(cwd, process.env);
  for (const w of warnings) process.stderr.write(`receipts: ${w}\n`);
  if (config.mode === 'off') return;

  let transcript = '';
  const tp = resolveTranscriptPath(input.transcript_path);
  if (tp) {
    try {
      transcript = readFileSync(tp, 'utf8');
    } catch {
      transcript = '';
    }
  }

  const result = evaluate({ input, transcript, config });
  for (const w of result.warnings) process.stderr.write(`receipts: ${w}\n`);
  if (config.log && (result.claims.length > 0 || result.fabricated.length > 0 || result.outputMismatch.length > 0)) {
    appendLog(cwd, logEntry(result, { mode: config.mode, session: typeof input.session_id === 'string' ? input.session_id : undefined }));
  }
  const out = hookOutput(result, config.blockWith);
  if (out.stdout) process.stdout.write(out.stdout);
  if (out.stderr) process.stderr.write(out.stderr);
  process.exitCode = out.exitCode;
}

main().catch(fail);
