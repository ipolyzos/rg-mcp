import { describe, it, expect } from 'vitest';
import {
  formatRipgrepMaxFilesize,
  parseGrepOutput,
  parseRipgrepJsonStream,
} from './output.js';

describe('formatRipgrepMaxFilesize', () => {
  it('uses byte and K suffixes', () => {
    expect(formatRipgrepMaxFilesize(100)).toBe('100B');
    expect(formatRipgrepMaxFilesize(1024)).toBe('1K');
    expect(formatRipgrepMaxFilesize(10 * 1024 * 1024)).toBe('10M');
  });
});

describe('parseRipgrepJsonStream', () => {
  it('collects match records', () => {
    const line = JSON.stringify({
      type: 'match',
      data: {
        path: { text: '/proj/a.ts' },
        line_number: 4,
        lines: { text: 'const x = 1;\n' },
      },
    });
    const { matches, truncated } = parseRipgrepJsonStream(`${line}\n`, 10, 100);
    expect(truncated).toBe(false);
    expect(matches).toEqual([{ path: '/proj/a.ts', line: 4, text: 'const x = 1;' }]);
  });

  it('respects maxResults', () => {
    const row = {
      type: 'match',
      data: {
        path: { text: '/f' },
        line_number: 1,
        lines: { text: 'a\n' },
      },
    };
    const stdout = [0, 1]
      .map((i) => JSON.stringify({ ...row, data: { ...row.data, line_number: i } }))
      .join('\n');
    const { matches, truncated } = parseRipgrepJsonStream(stdout, 1, 50);
    expect(matches).toHaveLength(1);
    expect(truncated).toBe(true);
  });
});

describe('parseGrepOutput', () => {
  it('parses path:line:text', () => {
    const { matches, truncated } = parseGrepOutput('/x/y:9:needle here', 5, 80);
    expect(truncated).toBe(false);
    expect(matches[0]).toEqual({
      path: '/x/y',
      line: 9,
      text: 'needle here',
    });
  });
});
