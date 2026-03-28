import type { SearchMatch } from '../types.js';

export function formatRipgrepMaxFilesize(bytes: number): string {
  if (bytes <= 0) return '1K';
  if (bytes < 1024) return `${String(bytes)}B`;
  if (bytes < 1024 * 1024) {
    const k = Math.ceil(bytes / 1024);
    return `${String(k)}K`;
  }
  const m = Math.ceil(bytes / (1024 * 1024));
  return `${String(m)}M`;
}

interface RgJsonMatch {
  readonly type?: string;
  readonly data?: {
    readonly path?: { readonly text?: string };
    readonly lines?: { readonly text?: string };
    readonly line_number?: unknown;
  };
}

function trimSnippet(text: string, maxLen: number): string {
  const normalized = text.replace(/\r?\n$/, '');
  if (normalized.length <= maxLen) return normalized;
  return normalized.slice(0, maxLen) + '…';
}

export function parseRipgrepJsonStream(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): { readonly matches: SearchMatch[]; readonly truncated: boolean } {
  const matches: SearchMatch[] = [];
  const lines = stdout.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    let obj: RgJsonMatch;
    try {
      obj = JSON.parse(line) as RgJsonMatch;
    } catch {
      continue;
    }
    if (obj.type !== 'match' || !obj.data) continue;
    const p = obj.data.path?.text;
    const ln = obj.data.line_number;
    const raw = obj.data.lines?.text ?? '';
    if (p === undefined || typeof ln !== 'number' || !Number.isFinite(ln)) continue;
    matches.push({
      path: p,
      line: ln,
      text: trimSnippet(raw, maxSnippetLength),
    });
    if (matches.length >= maxResults) {
      return { matches, truncated: true };
    }
  }
  return { matches, truncated: false };
}

export function parseGrepOutput(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): { readonly matches: SearchMatch[]; readonly truncated: boolean } {
  const matches: SearchMatch[] = [];
  for (const line of stdout.split('\n')) {
    if (!line) continue;
    const m = /^(.+):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    const file = m[1];
    const lineNo = m[2];
    const text = m[3] ?? '';
    if (file === undefined || lineNo === undefined) continue;
    const n = Number.parseInt(lineNo, 10);
    if (!Number.isFinite(n)) continue;
    matches.push({
      path: file,
      line: n,
      text: trimSnippet(text, maxSnippetLength),
    });
    if (matches.length >= maxResults) {
      return { matches, truncated: true };
    }
  }
  return { matches, truncated: false };
}

export function summarizeProcessDiagnostics(result: {
  exitCode: number | null;
  timedOut: boolean;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}): string[] {
  const d: string[] = [];
  if (result.timedOut) d.push('search timed out');
  if (result.stdoutTruncated) d.push('stdout was truncated at configured maxOutputBytes');
  if (result.stderrTruncated) d.push('stderr was truncated (internal limit)');
  if (result.exitCode !== null && result.exitCode !== 0 && result.stderr.trim()) {
    d.push(`process stderr: ${result.stderr.trim().slice(0, 2000)}`);
  }
  return d;
}
