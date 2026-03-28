/**
 * Map subprocess I/O state + parser caps to `truncated` / `truncationReason` (schema v1).
 */

import type { TruncationReason } from '../types.js';
import { summarizeProcessDiagnostics } from './output.js';
import type { RunProcessResult } from './process.js';

export type SubprocessIoSlice = Pick<
  RunProcessResult,
  'stdoutTruncated' | 'exitCode' | 'timedOut' | 'stderr' | 'stderrTruncated'
>;

/** After parsing a capped match list (ripgrep JSON or grep lines). */
export function truncationForMatchListParse(
  hitResultCap: boolean,
  stdoutTruncated: boolean,
): { truncated: boolean; truncationReason?: TruncationReason } {
  if (stdoutTruncated) {
    return { truncated: true, truncationReason: 'output_byte_limit' };
  }
  if (hitResultCap) {
    return { truncated: true, truncationReason: 'match_limit' };
  }
  return { truncated: false };
}

/** `count_matches` may set line_parse_limit when stats parsing fails. */
export function mergeStdoutAndParserTruncation(
  stdoutTruncated: boolean,
  parseTruncated: boolean,
): { truncated: boolean; truncationReason?: TruncationReason } {
  if (stdoutTruncated) {
    return { truncated: true, truncationReason: 'output_byte_limit' };
  }
  if (parseTruncated) {
    return { truncated: true, truncationReason: 'line_parse_limit' };
  }
  return { truncated: false };
}

/** Infrastructure failure: spawn error or subprocess timeout. */
export function failureStateFromInfrastructure(
  raw: RunProcessResult,
  reason: 'timeout' | 'spawn_failed',
): { warnings: string[]; truncated: boolean; truncationReason?: TruncationReason } {
  const warnings = summarizeProcessDiagnostics(raw);
  if (reason === 'timeout') {
    return { warnings, truncated: true, truncationReason: 'timeout' };
  }
  return { warnings, truncated: false };
}

/** Search binary exited with tool error (e.g. rg ≥2) or stdout was truncated mid-parse. */
export function failureStateFromSearchToolError(raw: RunProcessResult): {
  warnings: string[];
  truncated: boolean;
  truncationReason?: TruncationReason;
} {
  const warnings = summarizeProcessDiagnostics(raw);
  const truncated = raw.stdoutTruncated;
  return truncated
    ? { warnings, truncated, truncationReason: 'output_byte_limit' }
    : { warnings, truncated };
}
