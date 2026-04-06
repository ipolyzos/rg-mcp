/** Prefer `rg`, or `auto` to use ripgrep when present and grep otherwise. */
export type SearchBackendPreference = 'rg' | 'grep' | 'auto';

export type ResolvedSearchBackend = 'rg' | 'grep';

/** Binary named in structured JSON results (`rg` or `grep`). */
export type SearchBackendId = 'rg' | 'grep';

export type QueryMode = 'text' | 'regex';

export type TruncationReason =
  | 'output_byte_limit'
  | 'match_limit'
  | 'timeout'
  | 'line_parse_limit';

/** Bump only when breaking JSON shape for clients. */
export const TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION = 1 as const;

export interface TextSearchMcpConfig {
  roots: string[];
  maxResults: number;
  maxFileBytes: number;
  maxSnippetLength: number;
  backend: SearchBackendPreference;
  processTimeoutMs: number;
  maxOutputBytes: number;
}

/**
 * Row from ripgrep/grep parsers (line-aligned).
 * `text` is the snippet (typically the full line); `matchText` is the matched span when known.
 */
export interface SearchMatch {
  path: string;
  line: number;
  text: string;
  matchText?: string;
  column?: number;
}

/**
 * Stable per-match row for LLM/tool consumers.
 * - `matchText`: matched portion when known (often whole line for line tools).
 * - `snippet`: display preview (may equal `matchText`).
 */
export interface MatchRecord {
  path: string;
  line: number;
  column?: number;
  matchText: string;
  snippet: string;
}

export interface FileMatchAggregation {
  path: string;
  matchCount: number;
}

/**
 * Fields shared by every tool `structuredContent` payload (schema version 1).
 * `completedSuccessfully === true` means no infrastructure/tool error; callers
 * should use `totalMatchCount === 0` for “no results”, not an error flag.
 */
export interface TextSearchMcpResultCommon {
  schemaVersion: typeof TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION;
  backend: SearchBackendId;
  queryMode: QueryMode;
  /** Configured allowed roots (canonical paths) that were in scope for this call. */
  rootsSearched: string[];
  pattern: string;
  includePatterns?: string[];
  excludePatterns?: string[];
  /** Relative directory scope under roots, if any. */
  pathScope?: string;
  totalMatchCount: number;
  truncated: boolean;
  truncationReason?: TruncationReason;
  /** Truncation, stub mode, grep fallback limits, etc. */
  warnings: string[];
  completedSuccessfully: boolean;
}

export interface SearchTextToolResult extends TextSearchMcpResultCommon {
  tool: 'search_text';
  queryMode: 'text';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

export interface SearchRegexToolResult extends TextSearchMcpResultCommon {
  tool: 'search_regex';
  queryMode: 'regex';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

export interface CountMatchesToolResult extends TextSearchMcpResultCommon {
  tool: 'count_matches';
  groupByFile: boolean;
  /** Distinct paths with at least one match (from ripgrep stats or aggregation). */
  filesWithMatches: number;
  byFile: FileMatchAggregation[];
}

export interface SearchInFilesToolResult extends TextSearchMcpResultCommon {
  tool: 'search_in_files';
  queryMode: 'text' | 'regex';
  fileIncludeGlobs: string[];
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

export type TextSearchMcpToolResult =
  | SearchTextToolResult
  | SearchRegexToolResult
  | CountMatchesToolResult
  | SearchInFilesToolResult;

/** From `grep --version` at startup when `backend` is `grep` (GNU required). */
export interface GrepBackendCapabilities {
  readonly isGnuGrep: boolean;
  readonly versionLine?: string;
}

/** Passed into tool handlers once the server has resolved config and backend. */
export interface ToolContext {
  readonly config: TextSearchMcpConfig;
  readonly backend: ResolvedSearchBackend;
  /** Set when `backend === 'grep'` after GNU grep verification. */
  readonly grepCapabilities?: GrepBackendCapabilities | undefined;
}
