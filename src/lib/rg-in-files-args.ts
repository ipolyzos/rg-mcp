/**
 * ripgrep argv for `search_in_files` (JSON via `runRipgrepJson`).
 * Pattern always passed as `--regexp`; literal mode adds `-F`.
 */

export function buildRipgrepSearchInFilesArgs(options: {
  readonly pattern: string;
  readonly queryMode: 'text' | 'regex';
  readonly multiline: boolean;
  readonly searchPaths: readonly string[];
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
  readonly includeHidden: boolean;
  readonly maxFilesize: string;
}): string[] {
  const args: string[] = ['--max-filesize', options.maxFilesize];
  if (options.queryMode === 'text') {
    args.push('-F');
  } else {
    args.push('--engine', 'default');
    if (options.multiline) {
      args.push('-U', '--multiline-dotall');
    }
  }
  args.push('--regexp', options.pattern);
  if (!options.caseSensitive) {
    args.push('-i');
  }
  if (options.includeHidden) {
    args.push('--hidden');
  }
  for (const g of [...(options.includeGlobs ?? [])].sort((a, b) => a.localeCompare(b))) {
    args.push('--glob', g);
  }
  for (const g of [...(options.excludeGlobs ?? [])].sort((a, b) => a.localeCompare(b))) {
    args.push('--glob', `!${g}`);
  }
  args.push(...[...options.searchPaths].sort((a, b) => a.localeCompare(b)));
  return args;
}
