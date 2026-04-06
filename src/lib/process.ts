/**
 * Process execution layer for text-search-mcp.
 *
 * Security model:
 * - Use `child_process.spawn` only — **never** `exec` / `execFile` with a shell string.
 * - Always pass `shell: false` (explicit) and pass argv as a **string array** so the
 *   OS executes a single binary without shell interpolation (no `$VAR`, `;`, `|`, etc.).
 * - Patterns, paths, and globs must be separate argv elements; use `--` before a pattern
 *   when it could start with `-` (ripgrep convention).
 *
 * Search tools reuse `runProcess`, `runRipgrepJson`, and `runGrepSearch`; infrastructure
 * issues (spawn, timeout, stream caps) are separated from **search semantics** (e.g. rg
 * exit `1` = no matches) via `analyzeRipgrepRun` / `analyzeGrepRun`.
 */

import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';

export interface RunProcessOptions {
  command: string;
  args: readonly string[];
  cwd?: string | undefined;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
}

export interface RunProcessResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  /** Child failed to start (e.g. ENOENT) — infrastructure, not a search miss. */
  spawnError?: string | undefined;
}

/** Infrastructure failure before/around process lifetime. */
export type InfrastructureReason = 'spawn_failed' | 'timeout';

/** Outcome after `analyzeRipgrepRun` / `analyzeGrepRun`. */
export type RipgrepRunAnalysis =
  | { kind: 'infrastructure'; reason: InfrastructureReason; message?: string; raw: RunProcessResult }
  | {
      kind: 'search';
      /** ripgrep: exit 0 */
      hadReportedMatches: boolean;
      /** ripgrep: exit 1 — successful run, zero matches */
      noMatches: boolean;
      /** ripgrep: exit ≥2 or unexpected null code when process ran */
      toolError: boolean;
      raw: RunProcessResult;
    };

export type GrepRunAnalysis =
  | { kind: 'infrastructure'; reason: InfrastructureReason; message?: string; raw: RunProcessResult }
  | {
      kind: 'search';
      hadReportedMatches: boolean;
      noMatches: boolean;
      toolError: boolean;
      raw: RunProcessResult;
    };

function collectStream(
  stream: Readable,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];
    let truncated = false;

    stream.on('data', (chunk: string | Buffer) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
      if (total >= maxBytes) {
        truncated = true;
        return;
      }
      const room = maxBytes - total;
      if (buf.length <= room) {
        chunks.push(buf);
        total += buf.length;
      } else {
        chunks.push(buf.subarray(0, room));
        total += room;
        truncated = true;
      }
    });
    stream.on('error', reject);
    stream.on('end', () => {
      resolve({ text: Buffer.concat(chunks).toString('utf8'), truncated });
    });
  });
}

export async function runProcess(options: RunProcessOptions): Promise<RunProcessResult> {
  let timedOut = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    const child = spawn(options.command, options.args, {
      cwd: options.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
    });

    timeout = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      const killer = setTimeout(() => {
        child.kill('SIGKILL');
      }, 2000);
      killer.unref();
    }, options.timeoutMs);

    const stdoutP = collectStream(child.stdout, options.maxStdoutBytes);
    const stderrP = collectStream(child.stderr, options.maxStderrBytes);

    const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>(
      (resolve, reject) => {
        child.once('error', (err) => {
          reject(err);
        });
        child.on('close', (exitCode, sig) => {
          resolve([exitCode, sig]);
        });
      },
    );

    clearTimeout(timeout);
    const [out, err] = await Promise.all([stdoutP, stderrP]);

    return {
      stdout: out.text,
      stderr: err.text,
      exitCode: code,
      signal,
      timedOut,
      stdoutTruncated: out.truncated,
      stderrTruncated: err.truncated,
    };
  } catch (e) {
    if (timeout !== undefined) clearTimeout(timeout);
    const message = e instanceof Error ? e.message : String(e);
    return {
      stdout: '',
      stderr: '',
      exitCode: null,
      signal: null,
      timedOut,
      stdoutTruncated: false,
      stderrTruncated: false,
      spawnError: message,
    };
  }
}

/**
 * Ripgrep: 0 = match(es), 1 = no matches (not an error), ≥2 = error.
 * See https://github.com/BurntSushi/ripgrep/blob/master/README.md#exit-status
 */
export function analyzeRipgrepRun(raw: RunProcessResult): RipgrepRunAnalysis {
  if (raw.spawnError !== undefined && raw.spawnError !== '') {
    return {
      kind: 'infrastructure',
      reason: 'spawn_failed',
      message: raw.spawnError,
      raw,
    };
  }
  if (raw.timedOut) {
    return { kind: 'infrastructure', reason: 'timeout', raw };
  }
  if (raw.exitCode === 0) {
    return {
      kind: 'search',
      hadReportedMatches: true,
      noMatches: false,
      toolError: false,
      raw,
    };
  }
  if (raw.exitCode === 1) {
    return {
      kind: 'search',
      hadReportedMatches: false,
      noMatches: true,
      toolError: false,
      raw,
    };
  }
  return {
    kind: 'search',
    hadReportedMatches: false,
    noMatches: false,
    toolError: true,
    raw,
  };
}

/** GNU grep: 0 = found, 1 = not found, ≥2 error. */
export function analyzeGrepRun(raw: RunProcessResult): GrepRunAnalysis {
  if (raw.spawnError !== undefined && raw.spawnError !== '') {
    return {
      kind: 'infrastructure',
      reason: 'spawn_failed',
      message: raw.spawnError,
      raw,
    };
  }
  if (raw.timedOut) {
    return { kind: 'infrastructure', reason: 'timeout', raw };
  }
  if (raw.exitCode === 0) {
    return {
      kind: 'search',
      hadReportedMatches: true,
      noMatches: false,
      toolError: false,
      raw,
    };
  }
  if (raw.exitCode === 1) {
    return {
      kind: 'search',
      hadReportedMatches: false,
      noMatches: true,
      toolError: false,
      raw,
    };
  }
  return {
    kind: 'search',
    hadReportedMatches: false,
    noMatches: false,
    toolError: true,
    raw,
  };
}

/** Ensure `--json` is present for line-delimited JSON match output. */
export function withRipgrepJsonFlag(args: readonly string[]): string[] {
  if (args.includes('--json')) {
    return [...args];
  }
  return ['--json', ...args];
}

export async function runRipgrepJson(options: {
  args: readonly string[];
  cwd?: string | undefined;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
}): Promise<{ raw: RunProcessResult; analysis: RipgrepRunAnalysis }> {
  const raw = await runProcess({
    command: 'rg',
    args: withRipgrepJsonFlag(options.args),
    cwd: options.cwd,
    timeoutMs: options.timeoutMs,
    maxStdoutBytes: options.maxStdoutBytes,
    maxStderrBytes: options.maxStderrBytes,
  });
  return { raw, analysis: analyzeRipgrepRun(raw) };
}

export async function runGrepSearch(options: {
  args: readonly string[];
  cwd?: string | undefined;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
}): Promise<{ raw: RunProcessResult; analysis: GrepRunAnalysis }> {
  const raw = await runProcess({
    command: 'grep',
    args: options.args,
    cwd: options.cwd,
    timeoutMs: options.timeoutMs,
    maxStdoutBytes: options.maxStdoutBytes,
    maxStderrBytes: options.maxStderrBytes,
  });
  return { raw, analysis: analyzeGrepRun(raw) };
}

export async function isRipgrepAvailable(): Promise<boolean> {
  return commandAvailable('rg');
}

export async function isGrepAvailable(): Promise<boolean> {
  return commandAvailable('grep');
}

export async function commandAvailable(command: string, versionFlag = '--version'): Promise<boolean> {
  const r = await runProcess({
    command,
    args: [versionFlag],
    timeoutMs: 5000,
    maxStdoutBytes: 4096,
    maxStderrBytes: 4096,
  });
  if (r.spawnError !== undefined && r.spawnError !== '') return false;
  return r.exitCode === 0;
}
