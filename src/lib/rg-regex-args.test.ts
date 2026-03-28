import { describe, it, expect } from 'vitest';
import { buildRipgrepRegexSearchArgs } from './rg-regex-args.js';

describe('buildRipgrepRegexSearchArgs', () => {
  it('uses --engine default and --regexp for the pattern', () => {
    const args = buildRipgrepRegexSearchArgs({
      pattern: '(foo|bar)',
      searchPaths: ['/w'],
      caseSensitive: true,
      includeHidden: false,
      multiline: false,
      maxFilesize: '1M',
    });
    expect(args[0]).toBe('--engine');
    expect(args[1]).toBe('default');
    expect(args[2]).toBe('--regexp');
    expect(args[3]).toBe('(foo|bar)');
    expect(args.at(-1)).toBe('/w');
    expect(args).not.toContain('-F');
  });

  it('adds -i, --hidden, -U and --multiline-dotall when requested', () => {
    const args = buildRipgrepRegexSearchArgs({
      pattern: '.',
      searchPaths: ['/r'],
      caseSensitive: false,
      includeHidden: true,
      multiline: true,
      maxFilesize: '1K',
    });
    expect(args).toContain('-i');
    expect(args).toContain('--hidden');
    expect(args).toContain('-U');
    expect(args).toContain('--multiline-dotall');
  });
});
