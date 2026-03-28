import { realpath } from 'node:fs/promises';
import * as path from 'node:path';

export class PathError extends Error {
  declare readonly name: 'PathError';
  constructor(message: string) {
    super(message);
    this.name = 'PathError';
  }
}

function hasDotDotSegment(p: string): boolean {
  const segments = p.split(path.sep);
  return segments.some((s) => s === '..');
}

/**
 * Resolves directory targets for a search: all configured roots, or one path
 * under a root. User paths must stay within the allowlist (no absolute escape).
 */
export async function resolveSearchTargets(
  roots: readonly string[],
  subPath: string | undefined,
): Promise<string[]> {
  const resolvedRoots: string[] = await Promise.all(
    roots.map(
      async (r): Promise<string> =>
        realpath(path.resolve(r)).catch((): string => path.resolve(r)),
    ),
  );

  if (subPath === undefined || subPath === '' || subPath === '.') {
    return [...new Set(resolvedRoots)];
  }

  const normalized = path.normalize(subPath);
  if (path.isAbsolute(normalized)) {
    throw new PathError('path must be relative to a configured root');
  }
  if (normalized.startsWith('..' + path.sep) || normalized === '..') {
    throw new PathError('path must not traverse outside the root');
  }
  if (hasDotDotSegment(normalized)) {
    throw new PathError('path must not contain .. segments');
  }

  for (let i = 0; i < roots.length; i++) {
    const root = roots[i];
    const rootReal = resolvedRoots[i];
    if (root === undefined || rootReal === undefined) continue;
    const combined = path.resolve(root, normalized);
    const rel = path.relative(rootReal, combined);
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const candidate = await realpath(combined).catch(() => combined);
    const relCandidate = path.relative(rootReal, candidate);
    if (relCandidate.startsWith('..') || path.isAbsolute(relCandidate)) continue;
    return [candidate];
  }

  throw new PathError('path is not under any configured root');
}
