import type { SearchTextInput } from '../tools/tool-inputs.js';
import type { SearchTextToolResult, ToolContext, TruncationReason } from '../types.js';
import {
    INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP,
    prependGrepFallbackWarnings,
} from './grep-fallback.js';
import {
    matchListTruncationFields,
    matchListWarningLines,
    matchRecordsFromLineOrientedParse,
} from './match-list-from-parse.js';
import {
    aggregateMatchRecordsByPath,
    buildCommonResult,
    formatRipgrepMaxFilesize,
    parseGrepOutput,
    parseRipgrepJsonStream,
} from './output.js';
import { resolveAllowedRootSubset, resolveSearchTargets } from './paths.js';
import { runGrepSearch, runRipgrepJson, type RunProcessResult } from './process.js';
import type { LineOrientedParseOutcome } from './rg-json-parse.js';
import { buildGrepLiteralSearchArgs, buildRipgrepLiteralSearchArgs } from './rg-literal-args.js';
import { clampMaxResults, stderrCaptureBudget } from './search-bounds.js';
import {
    failureStateFromInfrastructure,
    failureStateFromSearchToolError,
} from './truncation-from-subprocess.js';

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
  parsed: LineOrientedParseOutcome,
  raw: RunProcessResult,
  extraWarnings: readonly string[],
): SearchTextToolResult {
  const matches = matchRecordsFromLineOrientedParse(parsed, ctx.config.roots);
  const { truncated, truncationReason } = matchListTruncationFields(parsed, raw);
  const warnings = matchListWarningLines(parsed, raw, extraWarnings);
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
  const maxResults = clampMaxResults(input.maxResults, ctx.config.maxResults);
  const caseSensitive = input.caseSensitive !== false;
  const includeHidden = input.includeHidden === true;

  if (includeHidden && ctx.backend === 'grep') {
    return buildFailedTextResult(ctx, input, narrowedRoots, {
      warnings: prependGrepFallbackWarnings(ctx, [INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP]),
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const warnings: string[] = [];
  const stderrBudget = stderrCaptureBudget(ctx.config.maxOutputBytes);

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
      const fail = failureStateFromInfrastructure(raw, analysis.reason);
      return buildFailedTextResult(ctx, input, narrowedRoots, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
      });
    }
    if (analysis.toolError) {
      const fail = failureStateFromSearchToolError(raw);
      return buildFailedTextResult(ctx, input, narrowedRoots, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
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
    const fail = failureStateFromInfrastructure(raw, analysis.reason);
    return buildFailedTextResult(ctx, input, narrowedRoots, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }
  if (analysis.toolError) {
    const fail = failureStateFromSearchToolError(raw);
    return buildFailedTextResult(ctx, input, narrowedRoots, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }

  const parsed = parseGrepOutput(raw.stdout, maxResults, ctx.config.maxSnippetLength);
  return successFromParsed(
    ctx,
    input,
    narrowedRoots,
    parsed,
    raw,
    prependGrepFallbackWarnings(ctx, warnings),
  );
}
