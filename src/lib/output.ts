import {
  RG_MCP_RESULT_SCHEMA_VERSION,
  type CountMatchesToolResult,
  type FileMatchAggregation,
  type MatchRecord,
  type RgMcpResultCommon,
  type SearchInFilesToolResult,
  type SearchRegexToolResult,
  type SearchMatch,
  type SearchTextToolResult,
  type ToolContext,
  type TruncationReason,
} from '../types.js';
import type {
  CountMatchesInput,
  SearchInFilesInput,
  SearchRegexInput,
  SearchTextInput,
} from '../tools/tool-inputs.js';

const STUB_WARNING =
  'Search execution is not implemented yet; this response is a structured stub only.';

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

/** Map parser output to stable `MatchRecord`s (optional UTF-8 column when known). */
export function searchMatchToRecord(match: SearchMatch, columnOverride?: number): MatchRecord {
  const snippet = match.text;
  const matchText = match.matchText ?? match.text;
  const col = columnOverride ?? match.column;
  const rec: MatchRecord = {
    path: match.path,
    line: match.line,
    matchText,
    snippet,
  };
  if (col !== undefined) {
    return { ...rec, column: col };
  }
  return rec;
}

/** Sorted per-file totals for dashboards / LLM summaries. */
export function aggregateMatchRecordsByPath(matches: readonly MatchRecord[]): FileMatchAggregation[] {
  const map = new Map<string, number>();
  for (const m of matches) {
    map.set(m.path, (map.get(m.path) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([path, matchCount]) => ({ path, matchCount }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function totalMatchCountFromRecords(matches: readonly MatchRecord[]): number {
  return matches.length;
}

export function totalMatchCountFromByFile(rows: readonly FileMatchAggregation[]): number {
  return rows.reduce((sum, r) => sum + r.matchCount, 0);
}

export function buildCommonResult(
  ctx: ToolContext,
  fields: {
    readonly queryMode: RgMcpResultCommon['queryMode'];
    readonly pattern: string;
    readonly includePatterns?: string[] | undefined;
    readonly excludePatterns?: string[] | undefined;
    readonly pathScope?: string | undefined;
    readonly totalMatchCount: number;
    readonly truncated: boolean;
    readonly truncationReason?: TruncationReason | undefined;
    readonly warnings: readonly string[];
    readonly completedSuccessfully: boolean;
  },
): RgMcpResultCommon {
  return {
    schemaVersion: RG_MCP_RESULT_SCHEMA_VERSION,
    backend: ctx.backend,
    queryMode: fields.queryMode,
    rootsSearched: [...ctx.config.roots],
    pattern: fields.pattern,
    totalMatchCount: fields.totalMatchCount,
    truncated: fields.truncated,
    warnings: [...fields.warnings],
    completedSuccessfully: fields.completedSuccessfully,
    ...(fields.includePatterns !== undefined ? { includePatterns: [...fields.includePatterns] } : {}),
    ...(fields.excludePatterns !== undefined ? { excludePatterns: [...fields.excludePatterns] } : {}),
    ...(fields.pathScope !== undefined ? { pathScope: fields.pathScope } : {}),
    ...(fields.truncationReason !== undefined ? { truncationReason: fields.truncationReason } : {}),
  };
}

export function createStubSearchTextResult(
  ctx: ToolContext,
  input: SearchTextInput,
): SearchTextToolResult {
  const common = buildCommonResult(ctx, {
    queryMode: 'text',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: 0,
    truncated: false,
    warnings: [STUB_WARNING],
    completedSuccessfully: true,
  });
  return { ...common, tool: 'search_text', queryMode: 'text', matches: [] };
}

export function createStubSearchRegexResult(
  ctx: ToolContext,
  input: SearchRegexInput,
): SearchRegexToolResult {
  const common = buildCommonResult(ctx, {
    queryMode: 'regex',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: 0,
    truncated: false,
    warnings: [STUB_WARNING],
    completedSuccessfully: true,
  });
  return { ...common, tool: 'search_regex', queryMode: 'regex', matches: [] };
}

export function createStubCountMatchesResult(
  ctx: ToolContext,
  input: CountMatchesInput,
): CountMatchesToolResult {
  const common = buildCommonResult(ctx, {
    queryMode: input.queryMode,
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: 0,
    truncated: false,
    warnings: [STUB_WARNING],
    completedSuccessfully: true,
  });
  return {
    ...common,
    tool: 'count_matches',
    groupByFile: input.groupByFile,
    byFile: [],
  };
}

export function createStubSearchInFilesResult(
  ctx: ToolContext,
  input: SearchInFilesInput,
): SearchInFilesToolResult {
  const globs = input.fileIncludeGlobs;
  const common = buildCommonResult(ctx, {
    queryMode: 'text',
    pattern: input.pattern,
    includePatterns: globs,
    excludePatterns: input.excludeGlob,
    pathScope: input.pathFilter,
    totalMatchCount: 0,
    truncated: false,
    warnings: [STUB_WARNING],
    completedSuccessfully: true,
  });
  return {
    ...common,
    tool: 'search_in_files',
    queryMode: 'text',
    fileIncludeGlobs: [...globs],
    matches: [],
  };
}

interface RgJsonMatch {
  readonly type?: string;
  readonly data?: {
    readonly path?: { readonly text?: string };
    readonly lines?: { readonly text?: string };
    readonly line_number?: unknown;
    readonly submatches?: readonly {
      readonly match?: { readonly text?: string };
      readonly start?: number;
    }[];
  };
}

function trimSnippet(text: string, maxLen: number): string {
  const normalized = text.replace(/\r?\n$/, '');
  if (normalized.length <= maxLen) return normalized;
  return normalized.slice(0, maxLen) + '…';
}

/** 1-based column from first submatch byte offset when ripgrep JSON provides it. */
function columnFromSubmatch(lineText: string, startByte?: number): number | undefined {
  if (startByte === undefined || !Number.isFinite(startByte) || startByte < 0) return undefined;
  const slice = Buffer.from(lineText, 'utf8').subarray(0, startByte + 1);
  const col = slice.toString('utf8').length;
  return col >= 1 ? col : undefined;
}

export interface LineOrientedParseOutcome {
  readonly matches: SearchMatch[];
  /** True when collection stopped because `maxResults` matches were gathered. */
  readonly hitResultCap: boolean;
}

export function parseRipgrepJsonStream(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): LineOrientedParseOutcome {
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
    const lineNoNl = raw.replace(/\r?\n$/, '');
    const sub = obj.data.submatches?.[0];
    const matchedSpan = sub?.match?.text;
    const start = sub?.start;
    const col = columnFromSubmatch(lineNoNl, start);
    const snippet = trimSnippet(lineNoNl, maxSnippetLength);
    const trimmedMatch =
      matchedSpan !== undefined && matchedSpan !== ''
        ? trimSnippet(matchedSpan, maxSnippetLength)
        : undefined;
    const row: SearchMatch = {
      path: p,
      line: ln,
      text: snippet,
      ...(trimmedMatch !== undefined ? { matchText: trimmedMatch } : {}),
      ...(col !== undefined ? { column: col } : {}),
    };
    matches.push(row);
    if (matches.length >= maxResults) {
      return { matches, hitResultCap: true };
    }
  }
  return { matches, hitResultCap: false };
}

export function parseGrepOutput(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): LineOrientedParseOutcome {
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
    const snippet = trimSnippet(text, maxSnippetLength);
    matches.push({
      path: file,
      line: n,
      text: snippet,
      matchText: snippet,
    });
    if (matches.length >= maxResults) {
      return { matches, hitResultCap: true };
    }
  }
  return { matches, hitResultCap: false };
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
