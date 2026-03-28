/**
 * Per-request limits derived from config (max results, subprocess stderr capture).
 */

const STDERR_CAPTURE_MAX = 256 * 1024;

/** Clamp client `maxResults` to [1, configMax]. */
export function clampMaxResults(requested: number | undefined, configMax: number): number {
  if (requested === undefined) return configMax;
  return Math.max(1, Math.min(requested, configMax));
}

/** Cap stderr read per search child so pathological rg/grep noise cannot dominate memory. */
export function stderrCaptureBudget(maxOutputBytes: number): number {
  return Math.min(STDERR_CAPTURE_MAX, maxOutputBytes);
}
