import type { FileMatchAggregation } from '../types.js';

/** Parse ripgrep `--stats` trailer, e.g. "3 matches" and "2 files contained matches". */
export function parseRipgrepStatsSummary(stdout: string): {
  readonly totalMatches: number;
  readonly filesWithMatches: number;
} | null {
  let totalMatches: number | undefined;
  let filesWithMatches: number | undefined;
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    const m = /^(\d+) matches$/.exec(t);
    if (m?.[1] !== undefined) {
      totalMatches = Number.parseInt(m[1], 10);
    }
    const f = /^(\d+) files contained matches$/.exec(t);
    if (f?.[1] !== undefined) {
      filesWithMatches = Number.parseInt(f[1], 10);
    }
  }
  if (totalMatches === undefined || filesWithMatches === undefined) {
    return null;
  }
  return { totalMatches, filesWithMatches };
}

/**
 * Parse `rg --count-matches` lines: `path:count`. Uses last `:` as separator so Windows
 * drive letters (`C:`) are handled when the count is trailing digits.
 */
export function parseRipgrepCountLines(stdout: string): FileMatchAggregation[] {
  const rows: FileMatchAggregation[] = [];
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const idx = t.lastIndexOf(':');
    if (idx <= 0) continue;
    const countStr = t.slice(idx + 1).trim();
    if (!/^\d+$/.test(countStr)) continue;
    const pathStr = t.slice(0, idx);
    const matchCount = Number.parseInt(countStr, 10);
    if (!Number.isFinite(matchCount)) continue;
    rows.push({ path: pathStr, matchCount });
  }
  return rows;
}

export function sumFileMatchCounts(rows: readonly FileMatchAggregation[]): number {
  return rows.reduce((s, r) => s + r.matchCount, 0);
}
