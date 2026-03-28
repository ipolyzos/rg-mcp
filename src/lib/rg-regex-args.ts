/**
 * Regex-mode argv for ripgrep. Pattern is always passed as `-e` / `--regexp` (separate argv slot).
 * `runRipgrepJson` prepends `--json`. Do not pass `-F`.
 *
 * Engine: `--engine default` (Rust regex, not PCRE2) for predictable, documented behavior.
 */

export function buildRipgrepRegexSearchArgs(options: {
  readonly pattern: string;
  readonly searchPaths: readonly string[];
  readonly includeGlobs?: readonly string[] | undefined;
  readonly excludeGlobs?: readonly string[] | undefined;
  readonly caseSensitive: boolean;
  readonly includeHidden: boolean;
  readonly multiline: boolean;
  readonly maxFilesize: string;
}): string[] {
  const args: string[] = [
    '--engine',
    'default',
    '--regexp',
    options.pattern,
    '--max-filesize',
    options.maxFilesize,
  ];
  if (!options.caseSensitive) {
    args.push('-i');
  }
  if (options.includeHidden) {
    args.push('--hidden');
  }
  if (options.multiline) {
    args.push('-U', '--multiline-dotall');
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
