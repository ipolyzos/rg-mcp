import type { SearchInFilesInput } from '../tools/tool-inputs.js';
import type { SearchInFilesToolResult, ToolContext, TruncationReason } from '../types.js';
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
import {
    assertResolvedFilesUnderScope,
    resolveAllowedRootSubset,
    resolveExplicitSearchFiles,
    resolveSearchTargets,
} from './paths.js';
import { runGrepSearch, runRipgrepJson } from './process.js';
import { RegexValidationError, validateSearchRegexPattern } from './regex-validate.js';
import { buildRipgrepSearchInFilesArgs } from './rg-in-files-args.js';
import { buildGrepLiteralSearchArgs } from './rg-literal-args.js';
import { clampMaxResults, stderrCaptureBudget } from './search-bounds.js';
import { extensionsToGlobs, mergeFileIncludePatterns } from './search-in-files-globs.js';
import {
    failureStateFromInfrastructure,
    failureStateFromSearchToolError,
} from './truncation-from-subprocess.js';

const GREP_REGEX_UNSUPPORTED =
  'search_in_files in regex mode requires ripgrep (`rg`); grep backend is not supported for this query mode.';

const EXPLICIT_OVERRIDES_GLOBS =
  'explicitFiles is set: fileIncludeGlobs and extensions are ignored; search is limited to the listed files (after validation).';

const ENGINE_NOTE =
  'search_in_files regex mode uses ripgrep `--engine default` (Rust regex), not PCRE2.';

function buildFailedInFilesResult(
  ctx: ToolContext,
  input: SearchInFilesInput,
  narrowedRoots: readonly string[],
  queryMode: 'text' | 'regex',
  fileIncludeGlobsOut: readonly string[],
  fields: {
    readonly warnings: string[];
    readonly completedSuccessfully: boolean;
    readonly truncated: boolean;
    readonly truncationReason?: TruncationReason | undefined;
  },
): SearchInFilesToolResult {
  const globs = [...fileIncludeGlobsOut];
  const common = buildCommonResult(ctx, {
    queryMode,
    pattern: input.pattern,
    includePatterns: globs.length > 0 ? globs : undefined,
    excludePatterns: input.excludeGlob,
    pathScope: input.pathFilter,
    totalMatchCount: 0,
    truncated: fields.truncated,
    truncationReason: fields.truncationReason,
    warnings: fields.warnings,
    completedSuccessfully: fields.completedSuccessfully,
  });
  return {
    ...common,
    tool: 'search_in_files',
    fileIncludeGlobs: globs,
    matches: [],
    rootsSearched: [...narrowedRoots],
  };
}

export async function runSearchInFiles(
  ctx: ToolContext,
  input: SearchInFilesInput,
): Promise<SearchInFilesToolResult> {
  const narrowedRoots = await resolveAllowedRootSubset(ctx.config.roots, input.root);
  const queryMode = input.queryMode;
  const multiline = input.multiline === true;
  const caseSensitive = input.caseSensitive !== false;
  const includeHidden = input.includeHidden === true;
  const maxResults = clampMaxResults(input.maxResults, ctx.config.maxResults);

  const extensionGlobs = input.extensions?.length ? extensionsToGlobs(input.extensions) : [];
  const mergedGlobs = mergeFileIncludePatterns(input.fileIncludeGlobs, extensionGlobs);

  if (queryMode === 'regex') {
    try {
      validateSearchRegexPattern(input.pattern, multiline);
    } catch (e) {
      const msg = e instanceof RegexValidationError ? e.message : String(e);
      return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, mergedGlobs, {
        warnings: [msg],
        completedSuccessfully: false,
        truncated: false,
      });
    }
  }

  const warnings: string[] = [];
  if (queryMode === 'regex') {
    warnings.push(ENGINE_NOTE);
  }
  if (multiline) {
    warnings.push('multiline mode enabled (`-U` + --multiline-dotall for ripgrep).');
  }

  const scopeTargets = await resolveSearchTargets(narrowedRoots, input.pathFilter);
  const explicit = input.explicitFiles?.length
    ? await resolveExplicitSearchFiles(narrowedRoots, input.explicitFiles)
    : [];
  if (explicit.length > 0) {
    await assertResolvedFilesUnderScope(scopeTargets, explicit);
    warnings.push(EXPLICIT_OVERRIDES_GLOBS);
  }

  if (explicit.length === 0 && mergedGlobs.length === 0) {
    return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, [], {
      warnings: [...warnings, 'Provide fileIncludeGlobs, extensions, and/or explicitFiles.'],
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const includeForResult = mergedGlobs;
  const searchPaths =
    explicit.length > 0 ? explicit : [...scopeTargets].sort((a, b) => a.localeCompare(b));

  const includeGlobsForRg =
    explicit.length > 0 ? undefined : mergedGlobs.length > 0 ? mergedGlobs : undefined;

  if (includeHidden && ctx.backend === 'grep') {
    return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
      warnings: prependGrepFallbackWarnings(ctx, [INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP]),
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const stderrBudget = stderrCaptureBudget(ctx.config.maxOutputBytes);

  if (ctx.backend === 'rg') {
    const args = buildRipgrepSearchInFilesArgs({
      pattern: input.pattern,
      queryMode,
      multiline,
      searchPaths,
      includeGlobs: includeGlobsForRg,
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
      return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
      });
    }
    if (analysis.toolError) {
      const fail = failureStateFromSearchToolError(raw);
      return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
      });
    }

    const parsed = parseRipgrepJsonStream(raw.stdout, maxResults, ctx.config.maxSnippetLength);
    const matches = matchRecordsFromLineOrientedParse(parsed, ctx.config.roots);
    const { truncated, truncationReason } = matchListTruncationFields(parsed, raw);
    const common = buildCommonResult(ctx, {
      queryMode,
      pattern: input.pattern,
      includePatterns: includeForResult.length > 0 ? includeForResult : undefined,
      excludePatterns: input.excludeGlob,
      pathScope: input.pathFilter,
      totalMatchCount: matches.length,
      truncated,
      truncationReason,
      warnings: matchListWarningLines(parsed, raw, warnings),
      completedSuccessfully: true,
    });
    const perFile = aggregateMatchRecordsByPath(matches);
    return {
      ...common,
      tool: 'search_in_files',
      fileIncludeGlobs: includeForResult,
      matches,
      rootsSearched: [...narrowedRoots],
      perFile,
    };
  }

  if (queryMode === 'regex') {
    return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, GREP_REGEX_UNSUPPORTED]),
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const grepArgs = buildGrepLiteralSearchArgs({
    pattern: input.pattern,
    searchPaths,
    includeGlobs: includeGlobsForRg,
    excludeGlobs: input.excludeGlob,
    caseSensitive,
  });

  const { raw, analysis } = await runGrepSearch({
    args: grepArgs,
    timeoutMs: ctx.config.processTimeoutMs,
    maxStdoutBytes: ctx.config.maxOutputBytes,
    maxStderrBytes: stderrBudget,
  });

  if (analysis.kind === 'infrastructure') {
    const fail = failureStateFromInfrastructure(raw, analysis.reason);
    return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }
  if (analysis.toolError) {
    const fail = failureStateFromSearchToolError(raw);
    return buildFailedInFilesResult(ctx, input, narrowedRoots, queryMode, includeForResult, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }

  const parsed = parseGrepOutput(raw.stdout, maxResults, ctx.config.maxSnippetLength);
  const matches = matchRecordsFromLineOrientedParse(parsed, ctx.config.roots);
  const { truncated, truncationReason } = matchListTruncationFields(parsed, raw);
  const common = buildCommonResult(ctx, {
    queryMode: 'text',
    pattern: input.pattern,
    includePatterns: includeForResult.length > 0 ? includeForResult : undefined,
    excludePatterns: input.excludeGlob,
    pathScope: input.pathFilter,
    totalMatchCount: matches.length,
    truncated,
    truncationReason,
    warnings: prependGrepFallbackWarnings(ctx, matchListWarningLines(parsed, raw, warnings)),
    completedSuccessfully: true,
  });
  const perFile = aggregateMatchRecordsByPath(matches);
  return {
    ...common,
    tool: 'search_in_files',
    fileIncludeGlobs: includeForResult,
    matches,
    rootsSearched: [...narrowedRoots],
    perFile,
  };
}
