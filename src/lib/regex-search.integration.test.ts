import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import { runSearchRegex } from './regex-search.js';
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

describe.skipIf(!hasRg)('runSearchRegex (ripgrep)', () => {
  it('matches with Rust regex and returns matchText from JSON', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-re-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 't.txt'), 'id: 42 and id: 7\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchRegex(ctx, { pattern: String.raw`id:\s*\d+` });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches.length).toBeGreaterThanOrEqual(1);
    expect(out.matches[0]?.matchText).toMatch(/id:\s*\d+/);
  });

  it('returns structured failure for invalid pattern before rg', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-re-bad-'));
    const root = await realpath(path.resolve(tmp));
    const ctx = baseCtx(root);
    const out = await runSearchRegex(ctx, { pattern: '(' });
    expect(out.completedSuccessfully).toBe(false);
    expect(out.matches).toHaveLength(0);
    expect(out.warnings.some((w) => w.includes('Pattern is not a valid') || w.includes('RegExp'))).toBe(
      true,
    );
  });

  it('rejects newline in pattern unless multiline', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-re-nl-'));
    const root = await realpath(path.resolve(tmp));
    const ctx = baseCtx(root);
    const out = await runSearchRegex(ctx, { pattern: 'a\nb' });
    expect(out.completedSuccessfully).toBe(false);
    const outOk = await runSearchRegex(ctx, { pattern: 'a\nb', multiline: true });
    expect(outOk.completedSuccessfully).toBe(true);
  });

  it('multiline + dotall can span lines', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-re-ml-'));
    const root = await realpath(path.resolve(tmp));
    await mkdir(path.join(root, 'src'), { recursive: true });
    await writeFile(path.join(root, 'src', 'x.txt'), 'START\nEND\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchRegex(ctx, {
      pattern: 'START.END',
      multiline: true,
      includeGlob: ['*.txt'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
  });

  it('fails when backend is grep', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-re-grep-'));
    const root = await realpath(path.resolve(tmp));
    const ctx: ToolContext = {
      ...baseCtx(root),
      backend: 'grep',
    };
    const out = await runSearchRegex(ctx, { pattern: 'x' });
    expect(out.completedSuccessfully).toBe(false);
    expect(out.warnings.some((w) => w.includes('grep'))).toBe(true);
  });
});
