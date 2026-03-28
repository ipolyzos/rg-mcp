import * as path from 'node:path';
import type { SearchRegexInput } from '../tools/tool-inputs.js';
import type { SearchMatch, SearchRegexToolResult, ToolContext, TruncationReason } from '../types.js';
import {
  aggregateMatchRecordsByPath,
  buildCommonResult,
  formatRipgrepMaxFilesize,
  parseRipgrepJsonStream,
  searchMatchToRecord,
  summarizeProcessDiagnostics,
} from './output.js';
import { resolveAllowedRootSubset, resolveSearchTargets } from './paths.js';
import { runRipgrepJson } from './process.js';
import { RegexValidationError, validateSearchRegexPattern } from './regex-validate.js';
import { buildRipgrepRegexSearchArgs } from './rg-regex-args.js';

const ENGINE_DOC_WARNING =
  'Regex engine: ripgrep `--engine default` (Rust regex, not PCRE2). Semantics differ from JavaScript RegExp; pre-check uses JS only as a best-effort.';

const GREP_UNSUPPORTED =
  'search_regex requires ripgrep (`rg`); this server is configured for the grep backend only.';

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
  const maxResults = effectiveMaxResults(input.maxResults, ctx.config.maxResults);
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
      warnings: [...warnings, GREP_UNSUPPORTED],
      completedSuccessfully: false,
      truncated: false,
    });
  }

  const stderrBudget = Math.min(256 * 1024, ctx.config.maxOutputBytes);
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
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
      completedSuccessfully: false,
      truncated: analysis.reason === 'timeout',
      truncationReason: analysis.reason === 'timeout' ? 'timeout' : undefined,
    });
  }

  if (analysis.toolError) {
    return buildFailedRegexResult(ctx, input, narrowedRoots, {
      warnings: [...warnings, ...summarizeProcessDiagnostics(raw)],
      completedSuccessfully: false,
      truncated: raw.stdoutTruncated,
      truncationReason: raw.stdoutTruncated ? 'output_byte_limit' : undefined,
    });
  }

  const parsed = parseRipgrepJsonStream(raw.stdout, maxResults, ctx.config.maxSnippetLength);
  const matches = relativizeMatches(parsed.matches, ctx.config.roots).map((m) => searchMatchToRecord(m));
  const truncated = parsed.hitResultCap || raw.stdoutTruncated;
  let truncationReason: TruncationReason | undefined;
  if (raw.stdoutTruncated) {
    truncationReason = 'output_byte_limit';
  } else if (parsed.hitResultCap) {
    truncationReason = 'match_limit';
  }
  const diag = summarizeProcessDiagnostics(raw);
  const common = buildCommonResult(ctx, {
    queryMode: 'regex',
    pattern: input.pattern,
    includePatterns: input.includeGlob,
    excludePatterns: input.excludeGlob,
    pathScope: input.path,
    totalMatchCount: matches.length,
    truncated,
    truncationReason,
    warnings: [...warnings, ...diag],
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
