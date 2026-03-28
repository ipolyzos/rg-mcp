import { describe, expect, it } from 'vitest';
import {
  MAX_RG_JSON_LINE_CHARS,
  matchEventToSearchMatch,
  parseRipgrepJsonLine,
  parseRipgrepJsonStream,
} from './rg-json-parse.js';

/** Representative `rg --json` sequence (stdin search). */
const SAMPLE_STREAM = [
  '{"type":"begin","data":{"path":{"text":"<stdin>"}}}',
  '{"type":"match","data":{"path":{"text":"<stdin>"},"lines":{"text":"hello world\\n"},"line_number":1,"absolute_offset":0,"submatches":[{"match":{"text":"world"},"start":6,"end":11}]}}',
  '{"type":"end","data":{"path":{"text":"<stdin>"},"binary_offset":null,"stats":{"elapsed":{"secs":0,"nanos":13180,"human":"0.000013s"},"searches":1,"searches_with_match":1,"bytes_searched":12,"bytes_printed":234,"matched_lines":1,"matches":1}}}',
  '{"data":{"elapsed_total":{"human":"0.000743s","nanos":743453,"secs":0},"stats":{"bytes_printed":234,"bytes_searched":12,"elapsed":{"human":"0.000013s","nanos":13180,"secs":0},"matched_lines":1,"matches":1,"searches":1,"searches_with_match":1}},"type":"summary"}',
].join('\n');

describe('parseRipgrepJsonLine', () => {
  it('classifies empty and malformed lines', () => {
    expect(parseRipgrepJsonLine('')).toEqual({ kind: 'empty' });
    expect(parseRipgrepJsonLine('   ')).toEqual({ kind: 'empty' });
    expect(parseRipgrepJsonLine('{not json')).toEqual({ kind: 'malformed_json' });
    expect(parseRipgrepJsonLine('null')).toEqual({ kind: 'not_object' });
  });

  it('classifies oversized lines without parsing', () => {
    const huge = 'x'.repeat(MAX_RG_JSON_LINE_CHARS + 1);
    expect(parseRipgrepJsonLine(huge)).toEqual({ kind: 'oversized' });
  });

  it('reads event type and payload', () => {
    const line = JSON.stringify({ type: 'begin', data: { path: { text: 'a.rs' } } });
    expect(parseRipgrepJsonLine(line)).toEqual({
      kind: 'event',
      eventType: 'begin',
      payload: { path: { text: 'a.rs' } },
    });
  });

  it('treats missing type as empty string', () => {
    expect(parseRipgrepJsonLine('{"data":{}}')).toMatchObject({
      kind: 'event',
      eventType: '',
      payload: {},
    });
  });
});

describe('matchEventToSearchMatch', () => {
  it('maps ripgrep match data to SearchMatch', () => {
    const data = {
      path: { text: '/proj/a.ts' },
      line_number: 4,
      lines: { text: 'const x = 1;\n' },
      submatches: [{ match: { text: 'x' }, start: 6, end: 7 }],
    };
    expect(matchEventToSearchMatch(data, 100)).toEqual({
      path: '/proj/a.ts',
      line: 4,
      text: 'const x = 1;',
      matchText: 'x',
      column: 7,
    });
  });

  it('coerces string line_number', () => {
    const data = {
      path: { text: 'f' },
      line_number: '12',
      lines: { text: 'z\n' },
    };
    const m = matchEventToSearchMatch(data, 50);
    expect(m?.line).toBe(12);
  });

  it('returns undefined without path or line', () => {
    expect(matchEventToSearchMatch({ lines: { text: 'a\n' } }, 50)).toBeUndefined();
    expect(
      matchEventToSearchMatch({ path: { text: 'p' }, lines: { text: 'a\n' } }, 50),
    ).toBeUndefined();
  });

  it('accepts match without submatches (line only)', () => {
    const data = {
      path: { text: 'x' },
      line_number: 1,
      lines: { text: 'whole line\n' },
      submatches: [],
    };
    expect(matchEventToSearchMatch(data, 80)).toEqual({
      path: 'x',
      line: 1,
      text: 'whole line',
    });
  });
});

describe('parseRipgrepJsonStream', () => {
  it('extracts matches from a full begin/match/end/summary stream', () => {
    const { matches, hitResultCap, malformedJsonLines, skippedMatchEvents, skippedOversizedLines } =
      parseRipgrepJsonStream(SAMPLE_STREAM, 50, 200);
    expect(hitResultCap).toBe(false);
    expect(malformedJsonLines).toBe(0);
    expect(skippedMatchEvents).toBe(0);
    expect(skippedOversizedLines).toBe(0);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      path: '<stdin>',
      line: 1,
      matchText: 'world',
      text: 'hello world',
    });
  });

  it('skips malformed lines and still collects matches', () => {
    const m = JSON.stringify({
      type: 'match',
      data: {
        path: { text: '/f' },
        line_number: 2,
        lines: { text: 'ok\n' },
      },
    });
    const stdout = ['{broken', m, m.replace('"line_number":2', '"line_number":3')].join('\n');
    const out = parseRipgrepJsonStream(stdout, 10, 50);
    expect(out.malformedJsonLines).toBe(1);
    expect(out.skippedOversizedLines).toBe(0);
    expect(out.matches).toHaveLength(2);
    expect(out.matches.map((x) => x.line)).toEqual([2, 3]);
  });

  it('ignores unknown event types', () => {
    const rows = [
      JSON.stringify({ type: 'context', data: {} }),
      JSON.stringify({
        type: 'match',
        data: { path: { text: 'a' }, line_number: 1, lines: { text: 'x\n' } },
      }),
    ].join('\n');
    const out = parseRipgrepJsonStream(rows, 5, 50);
    expect(out.matches).toHaveLength(1);
    expect(out.skippedMatchEvents).toBe(0);
  });

  it('counts invalid match payloads', () => {
    const bad = JSON.stringify({
      type: 'match',
      data: { line_number: 1, lines: { text: 'x\n' } },
    });
    const out = parseRipgrepJsonStream(bad, 5, 50);
    expect(out.matches).toHaveLength(0);
    expect(out.skippedMatchEvents).toBe(1);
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
    const { matches, hitResultCap } = parseRipgrepJsonStream(stdout, 1, 50);
    expect(matches).toHaveLength(1);
    expect(hitResultCap).toBe(true);
  });
});
