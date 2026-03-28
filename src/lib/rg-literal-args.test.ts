import { describe, it, expect } from 'vitest';
import { buildGrepLiteralSearchArgs, buildRipgrepLiteralSearchArgs } from './rg-literal-args.js';

describe('buildRipgrepLiteralSearchArgs', () => {
  it('uses -F, --, pattern, and paths as separate argv entries', () => {
    const args = buildRipgrepLiteralSearchArgs({
      pattern: '-e',
      searchPaths: ['/tmp/a', '/tmp/b'],
      includeGlobs: ['*.ts'],
      excludeGlobs: ['*.min.js'],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
    });
    expect(args[0]).toBe('-F');
    const dash = args.indexOf('--');
    expect(dash).toBeGreaterThan(-1);
    expect(args[dash + 1]).toBe('-e');
    expect(args.slice(dash + 2)).toEqual(['/tmp/a', '/tmp/b']);
    expect(args).toContain('*.ts');
    expect(args).toContain('!*.min.js');
    expect(args).not.toContain('-i');
  });

  it('adds -i and --hidden when requested', () => {
    const args = buildRipgrepLiteralSearchArgs({
      pattern: 'x',
      searchPaths: ['/r'],
      caseSensitive: false,
      includeHidden: true,
      maxFilesize: '1K',
    });
    expect(args).toContain('-i');
    expect(args).toContain('--hidden');
  });
});

describe('buildGrepLiteralSearchArgs', () => {
  it('separates pattern from paths with --', () => {
    const args = buildGrepLiteralSearchArgs({
      pattern: '-n',
      searchPaths: ['/proj'],
      caseSensitive: true,
    });
    const dash = args.lastIndexOf('--');
    expect(args[dash + 1]).toBe('-n');
    expect(args[dash + 2]).toBe('/proj');
  });
});
