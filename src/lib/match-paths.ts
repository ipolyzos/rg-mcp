/**
 * Express absolute match paths relative to configured search roots in tool results.
 */

import * as path from 'node:path';
import type { FileMatchAggregation, SearchMatch } from '../types.js';

/** If `filePath` lies under one of `roots`, return path relative to that root; else return unchanged. */
export function displayPathUnderRoots(filePath: string, roots: readonly string[]): string {
  const norm = path.normalize(filePath);
  for (const root of roots) {
    const rel = path.relative(root, norm);
    if (rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel))) {
      return rel === '' ? '.' : rel;
    }
  }
  return filePath;
}

export function relativizeSearchMatchPaths(
  matches: readonly SearchMatch[],
  roots: readonly string[],
): SearchMatch[] {
  return matches.map((m) => ({
    ...m,
    path: displayPathUnderRoots(m.path, roots),
  }));
}

export function relativizeFileAggregationPaths(
  rows: readonly FileMatchAggregation[],
  roots: readonly string[],
): FileMatchAggregation[] {
  return rows.map((r) => ({
    path: displayPathUnderRoots(r.path, roots),
    matchCount: r.matchCount,
  }));
}
