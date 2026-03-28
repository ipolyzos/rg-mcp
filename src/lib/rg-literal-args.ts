/**
 * Build argv for `rg` / grep literal search. Values are separate array elements (no shell).
 * Ripgrep: `runRipgrepJson` prepends `--json`; do not duplicate here.
 */

export function buildRipgrepLiteralSearchArgs(options: {
  readonly pattern: string;
  readonly searchPaths: readonly string[];
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
  readonly includeHidden: boolean;
  readonly maxFilesize: string;
}): string[] {
  const args: string[] = [
    '-F',
    '--max-filesize',
    options.maxFilesize,
  ];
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
  args.push('--', options.pattern);
  args.push(...options.searchPaths);
  return args;
}

export function buildGrepLiteralSearchArgs(options: {
  readonly pattern: string;
  readonly searchPaths: readonly string[];
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
}): string[] {
  const args = ['-R', '-n', '-I', '--binary-files=without-match'];
  if (!options.caseSensitive) {
    args.push('-i');
  }
  args.push('-F');
  for (const g of options.includeGlobs ?? []) {
    args.push(`--include=${g}`);
  }
  for (const g of options.excludeGlobs ?? []) {
    args.push(`--exclude=${g}`);
  }
  args.push('--', options.pattern);
  args.push(...options.searchPaths);
  return args;
}
