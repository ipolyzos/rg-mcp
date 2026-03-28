import { describe, expect, it } from 'vitest';
import type { RunProcessResult } from './process.js';
import {
  analyzeGrepRun,
  analyzeRipgrepRun,
  withRipgrepJsonFlag,
} from './process.js';

function baseRaw(overrides: Partial<RunProcessResult>): RunProcessResult {
  return {
    stdout: '',
    stderr: '',
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdoutTruncated: false,
    stderrTruncated: false,
    ...overrides,
  };
}

describe('analyzeRipgrepRun', () => {
  it('classifies exit 0 as matches', () => {
    const a = analyzeRipgrepRun(baseRaw({ exitCode: 0 }));
    expect(a).toMatchObject({
      kind: 'search',
      hadReportedMatches: true,
      noMatches: false,
      toolError: false,
    });
  });

  it('classifies exit 1 as no matches not failure', () => {
    const a = analyzeRipgrepRun(baseRaw({ exitCode: 1 }));
    expect(a).toMatchObject({
      kind: 'search',
      hadReportedMatches: false,
      noMatches: true,
      toolError: false,
    });
  });

  it('classifies exit 2 as tool error', () => {
    const a = analyzeRipgrepRun(baseRaw({ exitCode: 2, stderr: 'bad' }));
    expect(a).toMatchObject({ kind: 'search', toolError: true });
  });

  it('classifies spawn failure as infrastructure', () => {
    const a = analyzeRipgrepRun(baseRaw({ spawnError: 'ENOENT', exitCode: null }));
    expect(a).toMatchObject({ kind: 'infrastructure', reason: 'spawn_failed' });
  });

  it('classifies timeout as infrastructure', () => {
    const a = analyzeRipgrepRun(baseRaw({ timedOut: true, exitCode: null }));
    expect(a).toMatchObject({ kind: 'infrastructure', reason: 'timeout' });
  });
});

describe('analyzeGrepRun', () => {
  it('matches ripgrep-style 0/1 split', () => {
    expect(analyzeGrepRun(baseRaw({ exitCode: 0 }))).toMatchObject({
      kind: 'search',
      hadReportedMatches: true,
      noMatches: false,
    });
    expect(analyzeGrepRun(baseRaw({ exitCode: 1 }))).toMatchObject({
      kind: 'search',
      noMatches: true,
      toolError: false,
    });
  });
});

describe('withRipgrepJsonFlag', () => {
  it('prepends --json when missing', () => {
    expect(withRipgrepJsonFlag(['--', 'pat'])).toEqual(['--json', '--', 'pat']);
  });

  it('does not duplicate --json', () => {
    expect(withRipgrepJsonFlag(['--json', '--', 'pat'])).toEqual(['--json', '--', 'pat']);
  });
});
