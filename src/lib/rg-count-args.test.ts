import { describe, it, expect } from 'vitest';
import { buildRipgrepCountArgs } from './rg-count-args.js';

describe('buildRipgrepCountArgs', () => {
  it('uses --stats --quiet only in stats-only mode', () => {
    const totalOnly = buildRipgrepCountArgs({
      pattern: 'a',
      searchPaths: ['/r'],
      queryMode: 'text',
      caseSensitive: true,
      includeHidden: false,
      maxFilesize: '1M',
      statsOnly: true,
    });
    expect(totalOnly).toContain('--stats');
    expect(totalOnly).toContain('--quiet');
    expect(totalOnly).toContain('-F');

    const grouped = buildRipgrepCountArgs({
      pattern: 'a',
      searchPaths: ['/r'],
      queryMode: 'regex',
      caseSensitive: false,
      includeHidden: true,
      maxFilesize: '1K',
      statsOnly: false,
    });
    expect(grouped).not.toContain('--stats');
    expect(grouped).toContain('--count-matches');
    expect(grouped).toContain('--engine');
    expect(grouped).toContain('default');
    expect(grouped).toContain('-i');
    expect(grouped).toContain('--hidden');
  });
});
