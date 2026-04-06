import {
  TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION,
  type FileMatchAggregation,
  type MatchRecord,
  type TextSearchMcpResultCommon,
  type SearchMatch,
  type SearchTextToolResult,
  type ToolContext,
  type TruncationReason,
} from '../types.js';
import type { SearchTextInput } from '../tools/tool-inputs.js';
import type { LineOrientedParseOutcome } from './rg-json-parse.js';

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
    readonly queryMode: TextSearchMcpResultCommon['queryMode'];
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
): TextSearchMcpResultCommon {
  return {
    schemaVersion: TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION,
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

function trimSnippet(text: string, maxLen: number): string {
  const normalized = text.replace(/\r?\n$/, '');
  if (normalized.length <= maxLen) return normalized;
  return normalized.slice(0, maxLen) + '…';
}

export type { LineOrientedParseOutcome } from './rg-json-parse.js';
export { lineOrientedParseFootnotes, parseRipgrepJsonStream } from './rg-json-parse.js';

/** Bound per-line work when parsing `grep -Hn` output (paths with `:` in the name may mis-parse; see README). */
const MAX_GREP_OUTPUT_LINE_CHARS = 512_000;

export function parseGrepOutput(
  stdout: string,
  maxResults: number,
  maxSnippetLength: number,
): LineOrientedParseOutcome {
  const matches: SearchMatch[] = [];
  let skippedOversizedLines = 0;
  for (const line of stdout.split('\n')) {
    if (!line) continue;
    if (line.length > MAX_GREP_OUTPUT_LINE_CHARS) {
      skippedOversizedLines += 1;
      continue;
    }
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
      return {
        matches,
        hitResultCap: true,
        malformedJsonLines: 0,
        skippedMatchEvents: 0,
        skippedOversizedLines,
      };
    }
  }
  return {
    matches,
    hitResultCap: false,
    malformedJsonLines: 0,
    skippedMatchEvents: 0,
    skippedOversizedLines,
  };
}

export function summarizeProcessDiagnostics(result: {
  exitCode: number | null;
  timedOut: boolean;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}): string[] {
  const d: string[] = [];
  if (result.timedOut)
    d.push('Search subprocess timed out (TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS / legacy RG_MCP_PROCESS_TIMEOUT_MS).');
  if (result.stdoutTruncated) {
    d.push(
      'Stdout was truncated at TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES (legacy RG_MCP_MAX_OUTPUT_BYTES); results may be incomplete (truncationReason may be output_byte_limit).',
    );
  }
  if (result.stderrTruncated) {
    d.push('Stderr from search binary was truncated (internal capture limit).');
  }
  if (result.exitCode !== null && result.exitCode >= 2) {
    d.push(
      'Search process exited with an error code (often invalid pattern/flags or I/O). Inspect stderr snippet below.',
    );
  }
  if (result.exitCode !== null && result.exitCode !== 0 && result.stderr.trim()) {
    d.push(`process stderr: ${result.stderr.trim().slice(0, 2000)}`);
  }
  return d;
}
