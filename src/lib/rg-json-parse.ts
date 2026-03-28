/**
 * Ripgrep `--json` stream parsing (one JSON object per line on stdout).
 *
 * Event model (see `rg --help` and ripgrep JSON docs):
 *
 * - **begin** — Search started for one path. `data.path.text` names the file (or `<stdin>`).
 *   Carries no match payload; useful for progress UIs. We skip it for match extraction.
 *
 * - **match** — A search hit. `data` holds `path`, `line_number`, `lines.text` (the full logical
 *   line, usually terminated with `\n`), and `submatches[]` with `{ match: { text }, start, end }`
 *   where `start`/`end` are **byte offsets** into the line’s UTF-8 encoding (not grapheme indices).
 *
 * - **end** — Finished one path. `data.stats` has counts (`matched_lines`, `matches`, bytes, etc.).
 *
 * - **summary** — Run finished. `data.stats` aggregates totals; `data.elapsed_total` is wall time.
 *
 * - **context** — Emitted with `-C` / context flags; same shape concerns as match but type differs.
 *   We do not map context lines into `SearchMatch` unless we add a product decision to do so; they
 *   are ignored here so the parser stays stable.
 *
 * Any other `type` value is ignored. Lines that are empty, non-JSON, or JSON without a usable
 * `match` payload are skipped without throwing.
 */

import type { SearchMatch } from '../types.js';

/** Skip absurdly long lines so one JSONL record cannot allocate unbounded memory. */
export const MAX_RG_JSON_LINE_CHARS = 2 * 1024 * 1024;

/** Result of streaming `--json` stdout into `SearchMatch` rows (shared model before `MatchRecord`). */
export interface LineOrientedParseOutcome {
  readonly matches: SearchMatch[];
  /** Collection stopped early because `maxResults` matches were gathered. */
  readonly hitResultCap: boolean;
  /** Non-empty lines that failed `JSON.parse`. */
  readonly malformedJsonLines: number;
  /** JSON lines skipped: not an object, missing `type`, or `match` events lacking required fields. */
  readonly skippedMatchEvents: number;
  /** Lines longer than {@link MAX_RG_JSON_LINE_CHARS} (skipped without `JSON.parse`). */
  readonly skippedOversizedLines: number;
}

interface RgPathBlob {
  readonly text?: unknown;
}

interface RgSubmatchBlob {
  readonly match?: { readonly text?: unknown };
  readonly start?: unknown;
  readonly end?: unknown;
}

interface RgMatchDataBlob {
  readonly path?: { readonly text?: unknown };
  readonly lines?: { readonly text?: unknown };
  readonly line_number?: unknown;
  readonly submatches?: unknown;
}

interface RgJsonLineBlob {
  readonly type?: unknown;
  readonly data?: unknown;
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function asRgJsonLineBlob(obj: unknown): RgJsonLineBlob | undefined {
  if (!isRecord(obj)) return undefined;
  return obj as RgJsonLineBlob;
}

function trimSnippet(text: string, maxLen: number): string {
  const normalized = text.replace(/\r?\n$/, '');
  if (normalized.length <= maxLen) return normalized;
  return normalized.slice(0, maxLen) + '…';
}

/** 1-based column: UTF-8 code unit index after `start` bytes (ripgrep submatch offset). */
function columnFromSubmatchStart(lineText: string, startByte: number | undefined): number | undefined {
  if (startByte === undefined || !Number.isFinite(startByte) || startByte < 0) return undefined;
  const buf = Buffer.from(lineText, 'utf8');
  const end = Math.min(startByte + 1, buf.length);
  const slice = buf.subarray(0, end);
  const col = slice.toString('utf8').length;
  return col >= 1 ? col : undefined;
}

function coerceLineNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function coercePathText(raw: unknown): string | undefined {
  if (typeof raw === 'string' && raw.length > 0) return raw;
  if (!isRecord(raw)) return undefined;
  const t = (raw as RgPathBlob).text;
  return typeof t === 'string' && t.length > 0 ? t : undefined;
}

/**
 * Parse a single stdout line. Returns structured info for tests and future tooling;
 * match extraction uses {@link matchEventToSearchMatch} on `match` kinds only.
 */
export function parseRipgrepJsonLine(line: string):
  | { kind: 'empty' }
  | { kind: 'oversized' }
  | { kind: 'malformed_json' }
  | { kind: 'event'; eventType: string; payload: unknown }
  | { kind: 'not_object' } {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'empty' };
  if (trimmed.length > MAX_RG_JSON_LINE_CHARS) return { kind: 'oversized' };
  let obj: unknown;
  try {
    obj = JSON.parse(trimmed) as unknown;
  } catch {
    return { kind: 'malformed_json' };
  }
  const blob = asRgJsonLineBlob(obj);
  if (blob === undefined) return { kind: 'not_object' };
  const t = blob.type;
  const eventType = typeof t === 'string' ? t : '';
  return { kind: 'event', eventType, payload: blob.data };
}

function normalizeSubmatches(raw: unknown): RgSubmatchBlob[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: RgSubmatchBlob[] = [];
  for (const item of raw) {
    if (isRecord(item)) out.push(item as RgSubmatchBlob);
  }
  return out.length > 0 ? out : [];
}

/** Build one `SearchMatch` from a ripgrep `match` event’s `data` object, or `undefined` if invalid. */
export function matchEventToSearchMatch(data: unknown, maxSnippetLength: number): SearchMatch | undefined {
  if (!isRecord(data)) return undefined;
  const d = data as RgMatchDataBlob;
  const pathText = d.path !== undefined ? coercePathText(d.path) : undefined;
  const lineNo = coerceLineNumber(d.line_number);
  const rawLines = d.lines;
  const lineText =
    isRecord(rawLines) && typeof (rawLines as { text?: unknown }).text === 'string'
      ? (rawLines as { text: string }).text
      : '';
  if (pathText === undefined || lineNo === undefined) return undefined;

  const lineNoNl = lineText.replace(/\r?\n$/, '');
  const subs = normalizeSubmatches(d.submatches);
  const sub = subs !== undefined && subs.length > 0 ? subs[0] : undefined;
  let startByte: number | undefined;
  if (sub !== undefined && typeof sub.start === 'number' && Number.isFinite(sub.start)) {
    startByte = sub.start;
  }
  const matchedSpan =
    sub?.match !== undefined && typeof sub.match.text === 'string' ? sub.match.text : undefined;

  const col = columnFromSubmatchStart(lineNoNl, startByte);
  const snippet = trimSnippet(lineNoNl, maxSnippetLength);
  const trimmedMatch =
    matchedSpan !== undefined && matchedSpan !== ''
      ? trimSnippet(matchedSpan, maxSnippetLength)
      : undefined;

  const row: SearchMatch = {
    path: pathText,
    line: lineNo,
    text: snippet,
    ...(trimmedMatch !== undefined ? { matchText: trimmedMatch } : {}),
    ...(col !== undefined ? { column: col } : {}),
  };
  return row;
}

/**
 * Parse line-delimited ripgrep JSON into `SearchMatch[]`, enforcing `maxResults` and snippet length.
 * Non-`match` event types (`begin`, `end`, `summary`, `context`, unknown) are ignored.
 */
export function parseRipgrepJsonStream(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): LineOrientedParseOutcome {
  const matches: SearchMatch[] = [];
  let malformedJsonLines = 0;
  let skippedMatchEvents = 0;
  let skippedOversizedLines = 0;

  for (const line of stdout.split('\n')) {
    const parsed = parseRipgrepJsonLine(line);
    if (parsed.kind === 'empty') continue;
    if (parsed.kind === 'oversized') {
      skippedOversizedLines += 1;
      continue;
    }
    if (parsed.kind === 'malformed_json') {
      malformedJsonLines += 1;
      continue;
    }
    if (parsed.kind === 'not_object') {
      malformedJsonLines += 1;
      continue;
    }

    const { eventType, payload } = parsed;
    if (eventType === 'match') {
      const row = matchEventToSearchMatch(payload, maxSnippetLength);
      if (row === undefined) {
        skippedMatchEvents += 1;
        continue;
      }
      matches.push(row);
      if (matches.length >= maxResults) {
        return {
          matches,
          hitResultCap: true,
          malformedJsonLines,
          skippedMatchEvents,
          skippedOversizedLines,
        };
      }
      continue;
    }
  }

  return {
    matches,
    hitResultCap: false,
    malformedJsonLines,
    skippedMatchEvents,
    skippedOversizedLines,
  };
}

/** Non-fatal parse diagnostics for `warnings` (memory bounds; corrupt rg JSON lines). */
export function lineOrientedParseFootnotes(o: LineOrientedParseOutcome): string[] {
  const w: string[] = [];
  if (o.skippedOversizedLines > 0) {
    w.push(
      `Match output parse: skipped ${String(o.skippedOversizedLines)} oversized line(s) (server length cap; results may be incomplete).`,
    );
  }
  if (o.malformedJsonLines > 0) {
    w.push(
      `Ripgrep JSON parse: skipped ${String(o.malformedJsonLines)} line(s) that were not decodable JSON objects.`,
    );
  }
  return w;
}
