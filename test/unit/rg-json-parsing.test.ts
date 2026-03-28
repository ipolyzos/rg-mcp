/**
 * Category: ripgrep --json line parsing (defensive, shared match model).
 */
import { describe, expect, it } from 'vitest';
import { parseRipgrepJsonStream } from '../../src/lib/rg-json-parse.js';

describe('parseRipgrepJsonStream', () => {
  it('ignores begin/end/summary and keeps match rows', () => {
    const lines = [
      JSON.stringify({ type: 'begin', data: { path: { text: 'f' } } }),
      JSON.stringify({
        type: 'match',
        data: {
          path: { text: 'f' },
          line_number: 2,
          lines: { text: 'FIXTURE_LITERAL_XYZ\n' },
          submatches: [{ match: { text: 'FIXTURE_LITERAL_XYZ' }, start: 0, end: 18 }],
        },
      }),
      JSON.stringify({ type: 'end', data: { path: { text: 'f' }, stats: {} } }),
      JSON.stringify({ type: 'summary', data: { stats: {} } }),
    ].join('\n');
    const out = parseRipgrepJsonStream(lines, 10, 120);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.line).toBe(2);
    expect(out.matches[0]?.text).toContain('FIXTURE_LITERAL');
    expect(out.malformedJsonLines).toBe(0);
  });

  it('increments malformedJsonLines for corrupt rows', () => {
    const out = parseRipgrepJsonStream('{ not json\n', 5, 50);
    expect(out.matches).toHaveLength(0);
    expect(out.malformedJsonLines).toBeGreaterThanOrEqual(1);
  });
});
