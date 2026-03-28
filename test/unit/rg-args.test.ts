/**
 * Category: ripgrep argv construction (no shell, stable ordering where applicable).
 */
import { describe, expect, it } from 'vitest';
import { buildRipgrepCountArgs } from '../../src/lib/rg-count-args.js';
import { buildRipgrepSearchInFilesArgs } from '../../src/lib/rg-in-files-args.js';
import { buildRipgrepLiteralSearchArgs } from '../../src/lib/rg-literal-args.js';
import { buildRipgrepRegexSearchArgs } from '../../src/lib/rg-regex-args.js';

describe('ripgrep argument builders', () => {
  it('literal search puts pattern after -- and passes search paths', () => {
    const args = buildRipgrepLiteralSearchArgs({
      pattern: 'needle',
      searchPaths: ['/repo'],
      includeGlobs: ['*.ts'],
      excludeGlobs: [],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
    });
    expect(args).toContain('-F');
    expect(args).toContain('--');
    expect(args[args.length - 1]).toBe('/repo');
    const dash = args.indexOf('--');
    expect(args[dash + 1]).toBe('needle');
  });

  it('regex search does not use -F', () => {
    const args = buildRipgrepRegexSearchArgs({
      pattern: '\\d+',
      searchPaths: ['/r'],
      includeGlobs: undefined,
      excludeGlobs: [],
      caseSensitive: false,
      includeHidden: true,
      multiline: false,
      maxFilesize: '1M',
    });
    expect(args).not.toContain('-F');
    expect(args).toContain('--regexp');
  });

  it('count grouped mode uses --count-matches', () => {
    const args = buildRipgrepCountArgs({
      pattern: 'x',
      searchPaths: ['/p'],
      queryMode: 'text',
      includeGlobs: [],
      excludeGlobs: [],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '512K',
      statsOnly: false,
    });
    expect(args).toContain('--count-matches');
  });

  it('search_in_files sorts paths and globs', () => {
    const args = buildRipgrepSearchInFilesArgs({
      pattern: 'a',
      queryMode: 'text',
      multiline: false,
      searchPaths: ['/z', '/a'],
      includeGlobs: ['**/*.tsx', '**/*.ts'],
      excludeGlobs: ['**/node_modules/**'],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
    });
    expect(args.filter((x) => x === '--glob')).toHaveLength(3);
    const paths = args.slice(-2);
    expect(paths).toEqual(['/a', '/z']);
  });
});
