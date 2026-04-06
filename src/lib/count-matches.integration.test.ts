import { mkdtemp, realpath, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import { runCountMatches } from './count-matches-run.js';
import { isRipgrepAvailable } from './process.js';
import type { ToolContext } from '../types.js';

const hasRg = await isRipgrepAvailable();

function baseCtx(root: string): ToolContext {
  return {
    config: {
      roots: [root],
      maxResults: 200,
      maxFileBytes: 1024 * 1024,
      maxSnippetLength: 200,
      backend: 'auto',
      processTimeoutMs: 30_000,
      maxOutputBytes: 4 * 1024 * 1024,
    },
    backend: 'rg',
  };
}

describe.skipIf(!hasRg)('runCountMatches (ripgrep)', () => {
  it('totals-only mode uses --stats without listing each file', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cnt-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'a.txt'), 'x x\n', 'utf8');
    await writeFile(path.join(root, 'b.txt'), 'x\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runCountMatches(ctx, {
      pattern: 'x',
      groupByFile: false,
      queryMode: 'text',
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.groupByFile).toBe(false);
    expect(out.byFile).toEqual([]);
    expect(out.totalMatchCount).toBe(3);
    expect(out.filesWithMatches).toBe(2);
  });

  it('grouped mode returns per-file match counts', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cntg-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'a.txt'), 'x x\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runCountMatches(ctx, {
      pattern: 'x',
      groupByFile: true,
      queryMode: 'text',
    });
    expect(out.totalMatchCount).toBe(2);
    expect(out.filesWithMatches).toBe(1);
    expect(out.byFile).toEqual([{ path: 'a.txt', matchCount: 2 }]);
  });

  it('regex mode counts matches not lines', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cntr-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'r.txt'), 'aba aba\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runCountMatches(ctx, {
      pattern: String.raw`a+`,
      queryMode: 'regex',
      groupByFile: false,
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.totalMatchCount).toBe(4);
  });
});
