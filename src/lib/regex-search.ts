import type { SearchRegexInput } from '../tools/tool-inputs.js';
import type { SearchRegexToolResult, ToolContext, TruncationReason } from '../types.js';
import { prependGrepFallbackWarnings } from './grep-fallback.js';
import {
    matchListTruncationFields,
    matchListWarningLines,
    matchRecordsFromLineOrientedParse,
} from './match-list-from-parse.js';
import {
    aggregateMatchRecordsByPath,
    buildCommonResult,
    formatRipgrepMaxFilesize,
    parseRipgrepJsonStream,
} from './output.js';
import { resolveAllowedRootSubset, resolveSearchTargets } from './paths.js';
import { runRipgrepJson } from './process.js';
import { RegexValidationError, validateSearchRegexPattern } from './regex-validate.js';
import { buildRipgrepRegexSearchArgs } from './rg-regex-args.js';
import { clampMaxResults, stderrCaptureBudget } from './search-bounds.js';
import {
    failureStateFromInfrastructure,
    failureStateFromSearchToolError,
} from './truncation-from-subprocess.js';

const ENGINE_DOC_WARNING =
  'Regex engine: ripgrep `--engine default` (Rust regex, not PCRE2). Semantics differ from JavaScript RegExp; pre-check uses JS only as a best-effort.';

const GREP_UNSUPPORTED =
  'search_regex requires ripgrep (Rust regex + JSON stream output). GNU grep fallback cannot implement this tool.';

function buildFailedRegexResult(
  ctx: ToolContext,
  input: SearchRegexInput,
  narrowedRoots: readonly string[],
  fields: {
    readonly warnings: string[];
    readonly completedSuccessfully: boolean;
    readonly truncated: boolean;
    readonly truncationReason?: TruncationReason | undefined;
  },
): SearchRegexToolResult {
  const common = buildCommonResult(ctx, {
    queryMode: 'regex',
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
    tool: 'search_regex',
    queryMode: 'regex',
    matches: [],
    rootsSearched: [...narrowedRoots],
  };
}

/**
 * Regex search with ripgrep JSON (`--engine default`). Validates pattern before spawn when possible.
 */
export async function runSearchRegex(
  ctx: ToolContext,
  input: SearchRegexInput,
): Promise<SearchRegexToolResult> {
  const narrowedRoots = await resolveAllowedRootSubset(ctx.config.roots, input.root);
  const multiline = input.multiline === true;
  try {
    validateSearchRegexPattern(input.pattern, multiline);
  } catch (e) {
    const msg = e instanceof RegexValidationError ? e.message : String(e);
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: [msg],
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const targets = await resolveSearchTargets(narrowedRoots, input.path);
  const maxResults = clampMaxResults(input.maxResults, ctx.config.maxResults);
  const caseSensitive = input.caseSensitive !== false;
  const includeHidden = input.includeHidden === true;

  const warnings: string[] = [ENGINE_DOC_WARNING];
  if (multiline) {
    warnings.push(
      'multiline mode: ripgrep -U with --multiline-dotall (matches may span lines; higher memory use).',
    );
  }

  if (ctx.backend === 'grep') {
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, GREP_UNSUPPORTED]),
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const stderrBudget = stderrCaptureBudget(ctx.config.maxOutputBytes);
  const args = buildRipgrepRegexSearchArgs({
    pattern: input.pattern,
    searchPaths: targets,
    includeGlobs: input.includeGlob,
    excludeGlobs: input.excludeGlob,
    caseSensitive,
    includeHidden,
    multiline,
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
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...fail.warnings],
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }

  if (analysis.toolError) {
    const fail = failureStateFromSearchToolError(raw);
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...fail.warnings],
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }

  const parsed = parseRipgrepJsonStream(raw.stdout, maxResults, ctx.config.maxSnippetLength);
  const matches = matchRecordsFromLineOrientedParse(parsed, ctx.config.roots);
  const { truncated, truncationReason } = matchListTruncationFields(parsed, raw);
  const warningLines = matchListWarningLines(parsed, raw, warnings);
  const common = buildCommonResult(ctx, {
    queryMode: 'regex',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: matches.length,
    truncated,
    truncationReason,
    warnings: warningLines,
    completedSuccessfully: true,
  });
  const perFile = aggregateMatchRecordsByPath(matches);
  return {
    ...common,
    tool: 'search_regex',
    queryMode: 'regex',
    matches,
    rootsSearched: [...narrowedRoots],
    perFile,
  };
}
