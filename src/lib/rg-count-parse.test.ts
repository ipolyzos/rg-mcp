import { describe, it, expect } from 'vitest';
import {
  parseRipgrepCountLines,
  parseRipgrepStatsSummary,
  sumFileMatchCounts,
} from './rg-count-parse.js';

describe('parseRipgrepStatsSummary', () => {
  it('reads matches and files contained lines', () => {
    const text = `

3 matches
2 matched lines
2 files contained matches
`;
    expect(parseRipgrepStatsSummary(text)).toEqual({
      totalMatches: 3,
      filesWithMatches: 2,
    });
  });

  it('returns null if incomplete', () => {
    expect(parseRipgrepStatsSummary('3 matches')).toBeNull();
  });
});

describe('parseRipgrepCountLines', () => {
  it('splits on last colon for path:count', () => {
    const rows = parseRipgrepCountLines('/tmp/a.txt:2\n/tmp/b.ts:1\n');
    expect(rows).toEqual([
      { path: '/tmp/a.txt', matchCount: 2 },
      { path: '/tmp/b.ts', matchCount: 1 },
    ]);
    expect(sumFileMatchCounts(rows)).toBe(3);
  });
});
