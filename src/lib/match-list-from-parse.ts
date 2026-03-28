/**
 * Shared path from line-oriented ripgrep/grep parse → `MatchRecord`s + truncation + warning lines.
 */

import type { MatchRecord, TruncationReason } from '../types.js';
import { relativizeSearchMatchPaths } from './match-paths.js';
import { searchMatchToRecord, summarizeProcessDiagnostics } from './output.js';
import type { LineOrientedParseOutcome } from './rg-json-parse.js';
import { lineOrientedParseFootnotes } from './rg-json-parse.js';
import {
    truncationForMatchListParse,
    type SubprocessIoSlice,
} from './truncation-from-subprocess.js';

export function matchRecordsFromLineOrientedParse(
  parsed: LineOrientedParseOutcome,
  roots: readonly string[],
): MatchRecord[] {
  return relativizeSearchMatchPaths(parsed.matches, roots).map((m) => searchMatchToRecord(m));
}

/** Footnotes from parser + subprocess diagnostics, prefixed with caller context (e.g. grep fallback). */
export function matchListWarningLines(
  parsed: LineOrientedParseOutcome,
  raw: SubprocessIoSlice,
  prefixWarnings: readonly string[],
): string[] {
  return [
    ...prefixWarnings,
    ...lineOrientedParseFootnotes(parsed),
    ...summarizeProcessDiagnostics(raw),
  ];
}

export function matchListTruncationFields(
  parsed: LineOrientedParseOutcome,
  raw: SubprocessIoSlice,
): { truncated: boolean; truncationReason?: TruncationReason } {
  return truncationForMatchListParse(parsed.hitResultCap, raw.stdoutTruncated);
}
