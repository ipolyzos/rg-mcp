import type { CountMatchesInput } from '../tools/tool-inputs.js';
import type { CountMatchesToolResult, FileMatchAggregation, ToolContext, TruncationReason } from '../types.js';
import {
    GREP_COUNT_TOTALS_PERF_WARNING,
    INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP,
    prependGrepFallbackWarnings,
} from './grep-fallback.js';
import { relativizeFileAggregationPaths } from './match-paths.js';
import { buildCommonResult, formatRipgrepMaxFilesize, summarizeProcessDiagnostics } from './output.js';
import { resolveAllowedRootSubset, resolveSearchTargets } from './paths.js';
import { analyzeRipgrepRun, runGrepSearch, runProcess } from './process.js';
import { RegexValidationError, validateSearchRegexPattern } from './regex-validate.js';
import { buildRipgrepCountArgs } from './rg-count-args.js';
import {
    parseRipgrepCountLines,
    parseRipgrepStatsSummary,
    sumFileMatchCounts,
} from './rg-count-parse.js';
import { stderrCaptureBudget } from './search-bounds.js';
import {
    failureStateFromInfrastructure,
    failureStateFromSearchToolError,
    mergeStdoutAndParserTruncation,
} from './truncation-from-subprocess.js';

const REGEX_MODE_NOTE =
  'count_matches regex mode uses ripgrep `--engine default` (Rust regex), not PCRE2.';

const GREP_REGEX_UNSUPPORTED =
  'count_matches in regex mode requires ripgrep; grep backend does not support Rust-regex semantics here.';

const GREP_COUNT_NOTE =
  'grep backend: counts via `grep -Fro` (one output line per match); stdout volume scales with match count, unlike `rg --count-matches --stats --quiet`.';

function buildFailedCountResult(
  ctx: ToolContext,
  input: CountMatchesInput,
  narrowedRoots: readonly string[],
  queryMode: 'text' | 'regex',
  fields: {
    readonly warnings: string[];
    readonly completedSuccessfully: boolean;
    readonly truncated: boolean;
    readonly truncationReason?: TruncationReason | undefined;
  },
): CountMatchesToolResult {
  const common = buildCommonResult(ctx, {
    queryMode,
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
    tool: 'count_matches',
    groupByFile: input.groupByFile,
    filesWithMatches: 0,
    byFile: [],
    rootsSearched: [...narrowedRoots],
  };
}

/**
 * `count_matches` using ripgrep `--count-matches` (never `--json`).
 */
export async function runCountMatches(
  ctx: ToolContext,
  input: CountMatchesInput,
): Promise<CountMatchesToolResult> {
  const narrowedRoots = await resolveAllowedRootSubset(ctx.config.roots, input.root);
  const queryMode = input.queryMode;
  const caseSensitive = input.caseSensitive !== false;
  const includeHidden = input.includeHidden === true;
  const groupByFile = input.groupByFile;

  if (includeHidden && ctx.backend === 'grep') {
    return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
      warnings: prependGrepFallbackWarnings(ctx, [INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP]),
      completedSuccessfully: false,
      truncated: false,
    });
  }

  if (queryMode === 'regex') {
    try {
      validateSearchRegexPattern(input.pattern, false);
    } catch (e) {
      const msg = e instanceof RegexValidationError ? e.message : String(e);
      return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
        warnings: [msg],
        completedSuccessfully: false,
        truncated: false,
      });
    }
  }

  const warnings: string[] = [];
  if (queryMode === 'regex') {
    warnings.push(REGEX_MODE_NOTE);
  }

  const targets = await resolveSearchTargets(narrowedRoots, input.path);
  const stderrBudget = stderrCaptureBudget(ctx.config.maxOutputBytes);

  if (ctx.backend === 'rg') {
    const args = buildRipgrepCountArgs({
      pattern: input.pattern,
      searchPaths: targets,
      queryMode,
      includeGlobs: input.includeGlob,
      excludeGlobs: input.excludeGlob,
      caseSensitive,
      includeHidden,
      maxFilesize: formatRipgrepMaxFilesize(ctx.config.maxFileBytes),
      statsOnly: !groupByFile,
    });
    const raw = await runProcess({
      command: 'rg',
      args,
      timeoutMs: ctx.config.processTimeoutMs,
      maxStdoutBytes: ctx.config.maxOutputBytes,
      maxStderrBytes: stderrBudget,
    });
    const analysis = analyzeRipgrepRun(raw);

    if (analysis.kind === 'infrastructure') {
      const fail = failureStateFromInfrastructure(raw, analysis.reason);
      return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
      });
    }

    if (analysis.toolError) {
      const fail = failureStateFromSearchToolError(raw);
      return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
        warnings: [...warnings, ...fail.warnings],
        completedSuccessfully: false,
        truncated: fail.truncated,
        truncationReason: fail.truncationReason,
      });
    }

    if (!groupByFile) {
      const stats = parseRipgrepStatsSummary(raw.stdout);
      const diag = summarizeProcessDiagnostics(raw);
      const parseFailed = stats === null && !raw.stdoutTruncated;
      const { truncated, truncationReason } = mergeStdoutAndParserTruncation(
        raw.stdoutTruncated,
        parseFailed,
      );
      const totalMatchCount = stats?.totalMatches ?? 0;
      const filesWithMatches = stats?.filesWithMatches ?? 0;
      const extra = parseFailed
        ? ['Could not parse ripgrep --stats summary; totals defaulted to 0.']
        : [];
      const common = buildCommonResult(ctx, {
        queryMode,
        pattern: input.pattern,
        includePatterns: input.includeGlob,
        excludePatterns: input.excludeGlob,
        pathScope: input.path,
        totalMatchCount,
        truncated,
        truncationReason,
        warnings: [...warnings, ...diag, ...extra],
        completedSuccessfully: true,
      });
      return {
        ...common,
        tool: 'count_matches',
        groupByFile: false,
        filesWithMatches,
        byFile: [],
        rootsSearched: [...narrowedRoots],
      };
    }

    const rows = parseRipgrepCountLines(raw.stdout);
    const relativized = relativizeFileAggregationPaths(rows, ctx.config.roots);
    const sorted = [...relativized].sort((a, b) => a.path.localeCompare(b.path));
    const totalMatchCount = sumFileMatchCounts(sorted);
    const filesWithMatches = sorted.length;
    const diag = summarizeProcessDiagnostics(raw);
    const { truncated, truncationReason } = mergeStdoutAndParserTruncation(
      raw.stdoutTruncated,
      false,
    );
    const common = buildCommonResult(ctx, {
      queryMode,
      pattern: input.pattern,
      includePatterns: input.includeGlob,
      excludePatterns: input.excludeGlob,
      pathScope: input.path,
      totalMatchCount,
      truncated,
      truncationReason,
      warnings: [...warnings, ...diag],
      completedSuccessfully: true,
    });
    return {
      ...common,
      tool: 'count_matches',
      groupByFile: true,
      filesWithMatches,
      byFile: sorted,
      rootsSearched: [...narrowedRoots],
    };
  }

  if (queryMode === 'regex') {
    return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
      warnings: [...warnings, GREP_REGEX_UNSUPPORTED],
      completedSuccessfully: false,
      truncated: false,
    });
  }

  warnings.push(GREP_COUNT_NOTE);
  if (!groupByFile) {
    warnings.push(GREP_COUNT_TOTALS_PERF_WARNING);
  }

  const grepArgs = buildGrepCountArgs({
    pattern: input.pattern,
    searchPaths: targets,
    includeGlobs: input.includeGlob,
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
    return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }
  if (analysis.toolError) {
    const fail = failureStateFromSearchToolError(raw);
    return buildFailedCountResult(ctx, input, narrowedRoots, queryMode, {
      warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...fail.warnings]),
      completedSuccessfully: false,
      truncated: fail.truncated,
      truncationReason: fail.truncationReason,
    });
  }

  const aggregated = aggregateGrepCountOutput(raw.stdout);
  const relativized = relativizeFileAggregationPaths(aggregated, ctx.config.roots);
  const sorted = [...relativized].sort((a, b) => a.path.localeCompare(b.path));
  const totalMatchCount = sumFileMatchCounts(sorted);
  const filesWithMatches = sorted.filter((r) => r.matchCount > 0).length;
  const byFile = groupByFile ? sorted : [];
  const diag = summarizeProcessDiagnostics(raw);
  const { truncated, truncationReason } = mergeStdoutAndParserTruncation(raw.stdoutTruncated, false);

  const common = buildCommonResult(ctx, {
    queryMode,
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount,
    truncated,
    truncationReason,
    warnings: prependGrepFallbackWarnings(ctx, [...warnings, ...diag]),
    completedSuccessfully: true,
  });
  return {
    ...common,
    tool: 'count_matches',
    groupByFile,
    filesWithMatches,
    byFile,
    rootsSearched: [...narrowedRoots],
  };
}

/** `grep -rH -F -o` → one `path:matched` line per match; first colon splits path from rest. */
function aggregateGrepCountOutput(stdout: string): FileMatchAggregation[] {
  const map = new Map<string, number>();
  for (const line of stdout.split('\n')) {
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const filePath = line.slice(0, idx);
    map.set(filePath, (map.get(filePath) ?? 0) + 1);
  }
  return [...map.entries()].map(([p, matchCount]) => ({ path: p, matchCount }));
}

function buildGrepCountArgs(options: {
  readonly pattern: string;
  readonly searchPaths: readonly string[];
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
}): string[] {
  const args = ['-rH', '-F', '-o', '-I', '--binary-files=without-match'];
  if (!options.caseSensitive) {
    args.push('-i');
  }
  for (const g of options.includeGlobs ?? []) {
    args.push(`--include=${g}`);
  }
  for (const g of options.excludeGlobs ?? []) {
    args.push(`--exclude=${g}`);
  }
  args.push('--', options.pattern);
  args.push(...options.searchPaths);
  return args;
}
