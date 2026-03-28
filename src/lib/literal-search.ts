import * as path from 'node:path';
import type { SearchTextInput } from '../tools/tool-inputs.js';
import type { SearchMatch, SearchTextToolResult, ToolContext, TruncationReason } from '../types.js';
import {
  aggregateMatchRecordsByPath,
  buildCommonResult,
  formatRipgrepMaxFilesize,
  parseGrepOutput,
  parseRipgrepJsonStream,
  searchMatchToRecord,
  summarizeProcessDiagnostics,
} from './output.js';
import { resolveAllowedRootSubset, resolveSearchTargets } from './paths.js';
import { runGrepSearch, runRipgrepJson } from './process.js';
import { buildGrepLiteralSearchArgs, buildRipgrepLiteralSearchArgs } from './rg-literal-args.js';

const GREP_FALLBACK_WARNING =
  'grep backend: line-based output only; no ripgrep JSON or per-match column metadata.';

function effectiveMaxResults(requested: number | undefined, configMax: number): number {
  if (requested === undefined) return configMax;
  return Math.max(1, Math.min(requested, configMax));
}

function displayPath(filePath: string, roots: readonly string[]): string {
  const norm = path.normalize(filePath);
  for (const root of roots) {
    const rel = path.relative(root, norm);
    if (rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel))) {
      return rel === '' ? '.' : rel;
    }
  }
  return filePath;
}

function relativizeMatches(matches: readonly SearchMatch[], roots: readonly string[]): SearchMatch[] {
  return matches.map((m) => ({
    ...m,
    path: displayPath(m.path, roots),
  }));
}

function buildFailedTextResult(
  ctx: ToolContext,
  input: SearchTextInput,
  narrowedRoots: readonly string[],
  fields: {
    readonly warnings: string[];
    readonly completedSuccessfully: boolean;
    readonly truncated: boolean;
    readonly truncationReason?: TruncationReason | undefined;
  },
): SearchTextToolResult {
  const common = buildCommonResult(ctx, {
    queryMode: 'text',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: 0,
    truncated: fields.truncated,
    truncationReason: fields.truncationReason,
    warnings: fields.warnings,
    completedSuccessfully: fields.completedSuccessfully,
  });
  return {
    ...common,
    tool: 'search_text',
    queryMode: 'text',
    matches: [],
    rootsSearched: [...narrowedRoots],
  };
}

function successFromParsed(
  ctx: ToolContext,
  input: SearchTextInput,
  narrowedRoots: readonly string[],
  parsed: { matches: SearchMatch[]; hitResultCap: boolean },
  raw: {
    stdoutTruncated: boolean;
    exitCode: number | null;
    timedOut: boolean;
    stderr: string;
    stderrTruncated: boolean;
  },
  extraWarnings: readonly string[],
): SearchTextToolResult {
  const matches = relativizeMatches(parsed.matches, ctx.config.roots).map((m) =>
    searchMatchToRecord(m),
  );
  const truncated = parsed.hitResultCap || raw.stdoutTruncated;
  let truncationReason: TruncationReason | undefined;
  if (raw.stdoutTruncated) {
    truncationReason = 'output_byte_limit';
  } else if (parsed.hitResultCap) {
    truncationReason = 'match_limit';
  }
  const diag = summarizeProcessDiagnostics(raw);
  const warnings = [...extraWarnings, ...diag];
  const common = buildCommonResult(ctx, {
    queryMode: 'text',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: matches.length,
    truncated,
    truncationReason,
    warnings,
    completedSuccessfully: true,
  });
  const perFile = aggregateMatchRecordsByPath(matches);
  return {
    ...common,
    tool: 'search_text',
    queryMode: 'text',
    matches,
    rootsSearched: [...narrowedRoots],
    perFile,
  };
}

/**
 * Run literal (fixed-string) search across validated roots using ripgrep when
 * `ctx.backend === 'rg'`, otherwise grep.
 */
export async function runSearchText(
  ctx: ToolContext,
  input: SearchTextInput,
): Promise<SearchTextToolResult> {
  const narrowedRoots = await resolveAllowedRootSubset(ctx.config.roots, input.root);
  const targets = await resolveSearchTargets(narrowedRoots, input.path);
  const maxResults = effectiveMaxResults(input.maxResults, ctx.config.maxResults);
  const caseSensitive = input.caseSensitive !== false;
  const includeHidden = input.includeHidden === true;

  const warnings: string[] = [];
  if (ctx.backend === 'grep') {
    warnings.push(GREP_FALLBACK_WARNING);
  }
  if (includeHidden && ctx.backend === 'grep') {
    warnings.push(
      'includeHidden with grep backend: ripgrep-style hidden-file rules do not apply; verify results.',
    );
  }

  const stderrBudget = Math.min(256 * 1024, ctx.config.maxOutputBytes);

  if (ctx.backend === 'rg') {
    const args = buildRipgrepLiteralSearchArgs({
      pattern: input.pattern,
      searchPaths: targets,
      includeGlobs: input.includeGlob,
      excludeGlobs: input.excludeGlob,
      caseSensitive,
      includeHidden,
      maxFilesize: formatRipgrepMaxFilesize(ctx.config.maxFileBytes),
    });
    const { raw, analysis } = await runRipgrepJson({
      args,
      timeoutMs: ctx.config.processTimeoutMs,
      maxStdoutBytes: ctx.config.maxOutputBytes,
      maxStderrBytes: stderrBudget,
    });

    if (analysis.kind === 'infrastructure') {
      return buildFailedTextResult(ctx, input, narrowedRoots, {
        warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
        completedSuccessfully: false,
        truncated: analysis.reason === 'timeout',
        truncationReason: analysis.reason === 'timeout' ? 'timeout' : undefined,
      });
    }
    if (analysis.toolError) {
      return buildFailedTextResult(ctx, input, narrowedRoots, {
        warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
        completedSuccessfully: false,
        truncated: raw.stdoutTruncated,
        truncationReason: raw.stdoutTruncated ? 'output_byte_limit' : undefined,
      });
    }

    const parsed = parseRipgrepJsonStream(
      raw.stdout,
      maxResults,
      ctx.config.maxSnippetLength,
    );
    return successFromParsed(ctx, input, narrowedRoots, parsed, raw, warnings);
  }

  const args = buildGrepLiteralSearchArgs({
    pattern: input.pattern,
    searchPaths: targets,
    includeGlobs: input.includeGlob,
    excludeGlobs: input.excludeGlob,
    caseSensitive,
  });
  const { raw, analysis } = await runGrepSearch({
    args,
    timeoutMs: ctx.config.processTimeoutMs,
    maxStdoutBytes: ctx.config.maxOutputBytes,
    maxStderrBytes: stderrBudget,
  });

  if (analysis.kind === 'infrastructure') {
    return buildFailedTextResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
      completedSuccessfully: false,
      truncated: analysis.reason === 'timeout',
      truncationReason: analysis.reason === 'timeout' ? 'timeout' : undefined,
    });
  }
  if (analysis.toolError) {
    return buildFailedTextResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
      completedSuccessfully: false,
      truncated: raw.stdoutTruncated,
      truncationReason: raw.stdoutTruncated ? 'output_byte_limit' : undefined,
    });
  }

  const parsed = parseGrepOutput(raw.stdout, maxResults, ctx.config.maxSnippetLength);
  return successFromParsed(ctx, input, narrowedRoots, parsed, raw, warnings);
}
