import { describe, expect, it } from 'vitest';
import { buildRipgrepSearchInFilesArgs } from './rg-in-files-args.js';

describe('buildRipgrepSearchInFilesArgs', () => {
  it('sorts search paths and globs deterministically (literal mode)', () => {
    const args = buildRipgrepSearchInFilesArgs({
      pattern: 'foo',
      queryMode: 'text',
      multiline: false,
      includeGlobs: ['**/*.tsx', '**/*.ts'],
      excludeGlobs: ['**/dist/**'],
      searchPaths: ['/z', '/a'],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
    });
    expect(args).toEqual([
      '--max-filesize',
      '1M',
      '-F',
      '--regexp',
      'foo',
      '--glob',
      '**/*.ts',
      '--glob',
      '**/*.tsx',
      '--glob',
      '!**/dist/**',
      '/a',
      '/z',
    ]);
  });

  it('regex mode: no -F, adds -i and --hidden when requested', () => {
    const args = buildRipgrepSearchInFilesArgs({
      pattern: '\\d+',
      queryMode: 'regex',
      multiline: false,
      includeGlobs: undefined,
      excludeGlobs: [],
      searchPaths: ['/work'],
      caseSensitive: false,
      includeHidden: true,
      maxFilesize: '512K',
    });
    expect(args).toContain('--engine');
    expect(args).toContain('default');
    expect(args).not.toContain('-F');
    expect(args).toContain('-i');
    expect(args).toContain('--hidden');
    const regIdx = args.indexOf('--regexp');
    expect(regIdx).toBeGreaterThan(-1);
    expect(args[regIdx + 1]).toBe('\\d+');
    expect(args[args.length - 1]).toBe('/work');
  });

  it('regex multiline adds -U and --multiline-dotall', () => {
    const args = buildRipgrepSearchInFilesArgs({
      pattern: 'a.b',
      queryMode: 'regex',
      multiline: true,
      includeGlobs: [],
      excludeGlobs: [],
      searchPaths: ['/p'],
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
    });
    expect(args).toContain('-U');
    expect(args).toContain('--multiline-dotall');
  });
});
