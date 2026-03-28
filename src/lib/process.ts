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
}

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
  const child = spawn(options.command, options.args, {
    cwd: options.cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  });

  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
    const killer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 2000);
    killer.unref();
  }, options.timeoutMs);

  const stdoutP = collectStream(child.stdout, options.maxStdoutBytes);
  const stderrP = collectStream(child.stderr, options.maxStderrBytes);

  const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve, reject) => {
    child.once('error', reject);
    child.on('close', (exitCode, sig) => {
      resolve([exitCode, sig]);
    });
  });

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
}

export async function commandAvailable(command: string, versionFlag = '--version'): Promise<boolean> {
  const r = await runProcess({
    command,
    args: [versionFlag],
    timeoutMs: 5000,
    maxStdoutBytes: 4096,
    maxStderrBytes: 4096,
  });
  return r.exitCode === 0;
}
