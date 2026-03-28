/**
 * argv for `rg --count-matches` (cannot be combined with `--json`).
 * - `statsOnly`: `--stats --quiet` — no per-file lines; parse summary block for totals.
 * - Otherwise: one `path:count` line per file with matches (sum + optional breakdown).
 */

export function buildRipgrepCountArgs(options: {
  readonly pattern: string;
  readonly searchPaths: readonly string[];
  readonly queryMode: 'text' | 'regex';
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
  readonly includeHidden: boolean;
  readonly maxFilesize: string;
  readonly statsOnly: boolean;
}): string[] {
  const args: string[] = ['--count-matches', '--max-filesize', options.maxFilesize];
  if (options.statsOnly) {
    args.push('--stats', '--quiet');
  }
  if (options.queryMode === 'text') {
    args.push('-F');
  } else {
    args.push('--engine', 'default');
  }
  args.push('--regexp', options.pattern);
  if (!options.caseSensitive) {
    args.push('-i');
  }
  if (options.includeHidden) {
    args.push('--hidden');
  }
  for (const g of options.includeGlobs ?? []) {
    args.push('--glob', g);
  }
  for (const g of options.excludeGlobs ?? []) {
    args.push('--glob', `!${g}`);
  }
  args.push(...options.searchPaths);
  return args;
}
