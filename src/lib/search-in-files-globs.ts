/**
 * Include-pattern merging for `search_in_files` (deterministic ordering).
 */

/** Deterministic `*.ext` globs from extension tokens (leading dot optional). */
export function extensionsToGlobs(extensions: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of [...extensions].sort((a, b) => a.localeCompare(b))) {
    const e = raw.startsWith('.') ? raw.slice(1) : raw;
    if (!/^[a-zA-Z0-9+.-]{1,32}$/.test(e)) {
      throw new Error(`Invalid extension token: ${raw}`);
    }
    out.push(`*.${e}`);
  }
  return out;
}

export function mergeFileIncludePatterns(
  fileIncludeGlobs: readonly string[] | undefined,
  extensionGlobs: readonly string[],
): string[] {
  return [...new Set([...(fileIncludeGlobs ?? []), ...extensionGlobs])].sort((a, b) =>
    a.localeCompare(b),
  );
}
