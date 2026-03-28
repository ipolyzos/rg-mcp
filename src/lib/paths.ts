import { realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Machine-readable reason for `PathError` (tool clients may map to UX).
 *
 * Examples:
 * - `path_not_relative`: user passed `/etc/foo` — always anchor under an allowed root.
 * - `path_traversal`: `..` in `foo/../secrets` — normalized path could escape.
 * - `path_outside_roots`: relative path does not resolve under any configured root.
 * - `path_not_file`: resolved path is not a regular file (e.g. directory or missing).
 */
export type PathErrorCode =
  | 'path_not_relative'
  | 'path_traversal'
  | 'path_outside_roots'
  | 'path_not_file';

export class PathError extends Error {
  declare readonly name: 'PathError';
  readonly code: PathErrorCode;
  constructor(message: string, code: PathErrorCode) {
    super(message);
    this.name = 'PathError';
    this.code = code;
  }
}

function hasDotDotSegment(p: string): boolean {
  return p.split(path.sep).some((s) => s === '..');
}

/**
 * Returns true when `targetAbs` is exactly `rootReal` or a path beneath it.
 * Pure helper: use with already-resolved absolute paths.
 *
 * Security: we use `path.relative`: if it starts with `..` or is absolute, the
 * target lies outside `rootReal` (POSIX semantics; avoids naive prefix string
 * compares that break on `/root` vs `/root2`).
 */
export function isPathInsideRoot(rootReal: string, targetAbs: string): boolean {
  const rel = path.relative(rootReal, targetAbs);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

/**
 * Reject user-supplied search scoping paths that are absolute or contain `..`
 * segments before combining with a root. Prevents naming arbitrary filesystem
 * locations or normalizing outside the allowlist.
 */
export function assertRelativeSearchPath(userPath: string): void {
  const normalized = path.normalize(userPath);
  if (path.isAbsolute(normalized)) {
    throw new PathError(
      'Search path must be relative to an allowed root (absolute paths are not accepted).',
      'path_not_relative',
    );
  }
  if (normalized === '..' || normalized.startsWith(`..${path.sep}`)) {
    throw new PathError(
      'Search path must not start with parent directory segments (..).',
      'path_traversal',
    );
  }
  if (hasDotDotSegment(normalized)) {
    throw new PathError(
      'Search path must not contain ".." segments (path traversal).',
      'path_traversal',
    );
  }
}

/**
 * Resolves directory targets for a search:
 * - **no subPath** → all normalized allowed roots (search entire allowlist).
 * - **subPath** → single directory/file under exactly one matching root.
 *
 * `roots` should be the canonical list from `normalizeAllowedRoots()` at startup.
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

  assertRelativeSearchPath(subPath);
  const normalized = path.normalize(subPath);

  for (let i = 0; i < roots.length; i++) {
    const root = roots[i];
    const rootReal = resolvedRoots[i];
    if (root === undefined || rootReal === undefined) continue;
    const combined = path.resolve(root, normalized);
    if (!isPathInsideRoot(rootReal, combined)) continue;
    const rel = path.relative(rootReal, combined);
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const candidate = await realpath(combined).catch(() => combined);
    if (!isPathInsideRoot(rootReal, candidate)) continue;
    const relCandidate = path.relative(rootReal, candidate);
    if (relCandidate.startsWith('..') || path.isAbsolute(relCandidate)) continue;
    return [candidate];
  }

  throw new PathError(
    'Path is not under any configured allowed root. Use a path relative to one of the configured roots.',
    'path_outside_roots',
  );
}

/**
 * If `userRoot` is set, ensure it resolves to an entry in `configRoots` and return only that root.
 * Otherwise return a copy of the full allowlist.
 */
export async function resolveAllowedRootSubset(
  configRoots: readonly string[],
  userRoot: string | undefined,
): Promise<string[]> {
  if (userRoot === undefined || userRoot === '') {
    return [...configRoots];
  }
  let resolved: string;
  try {
    resolved = await realpath(path.resolve(userRoot.trim()));
  } catch {
    throw new PathError(
      'root path does not exist or is not reachable',
      'path_outside_roots',
    );
  }
  if (!configRoots.includes(resolved)) {
    throw new PathError(
      'root must be exactly one of the configured allowed roots (use the same canonical directory path as in server config).',
      'path_outside_roots',
    );
  }
  return [resolved];
}

/**
 * Resolve user `relativeFile` paths to canonical files under `configRoots`, sorted and deduped.
 * Each path must exist and be a regular file. Order: lexicographic on the relative input.
 */
export async function resolveExplicitSearchFiles(
  configRoots: readonly string[],
  relativeFiles: readonly string[],
): Promise<string[]> {
  const resolvedRoots: string[] = await Promise.all(
    configRoots.map(
      async (r): Promise<string> =>
        realpath(path.resolve(r)).catch((): string => path.resolve(r)),
    ),
  );

  const unique = [...new Set(relativeFiles.map((p) => path.normalize(p)))].sort((a, b) =>
    a.localeCompare(b),
  );
  const out = new Set<string>();

  for (const rel of unique) {
    assertRelativeSearchPath(rel);
    const normalized = path.normalize(rel);
    let found: string | undefined;
    for (let i = 0; i < configRoots.length; i++) {
      const root = configRoots[i];
      const rootReal = resolvedRoots[i];
      if (root === undefined || rootReal === undefined) continue;
      const combined = path.resolve(root, normalized);
      if (!isPathInsideRoot(rootReal, combined)) continue;
      const relToRoot = path.relative(rootReal, combined);
      if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) continue;
      let candidate: string;
      try {
        candidate = await realpath(combined);
      } catch {
        throw new PathError(
          `Explicit file path does not exist or is not reachable: ${rel}`,
          'path_not_file',
        );
      }
      if (!isPathInsideRoot(rootReal, candidate)) continue;
      const relCand = path.relative(rootReal, candidate);
      if (relCand.startsWith('..') || path.isAbsolute(relCand)) continue;
      let st;
      try {
        st = await stat(candidate);
      } catch {
        throw new PathError(
          `Explicit file path does not exist or is not reachable: ${rel}`,
          'path_not_file',
        );
      }
      if (!st.isFile()) {
        throw new PathError(
          `Explicit search path must be a regular file, not a directory: ${rel}`,
          'path_not_file',
        );
      }
      found = candidate;
      break;
    }
    if (found === undefined) {
      throw new PathError(
        `Explicit file is not under any configured allowed root: ${rel}`,
        'path_outside_roots',
      );
    }
    out.add(found);
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

/**
 * Each resolved file must lie under a directory scope target or match a single-file scope target.
 */
export async function assertResolvedFilesUnderScope(
  scopeTargets: readonly string[],
  resolvedFiles: readonly string[],
): Promise<void> {
  for (const f of resolvedFiles) {
    const fAbs = path.normalize(f);
    let ok = false;
    for (const scope of scopeTargets) {
      let s: string;
      try {
        s = await realpath(path.resolve(scope));
      } catch {
        continue;
      }
      let st;
      try {
        st = await stat(s);
      } catch {
        continue;
      }
      if (st.isFile()) {
        if (fAbs === s) ok = true;
      } else if (isPathInsideRoot(s, fAbs)) {
        ok = true;
      }
      if (ok) break;
    }
    if (!ok) {
      throw new PathError(
        `Explicit file is outside the requested path scope: ${fAbs}`,
        'path_outside_roots',
      );
    }
  }
}
