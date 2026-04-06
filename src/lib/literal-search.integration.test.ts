import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import { runSearchText } from './literal-search.js';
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

describe.skipIf(!hasRg)('runSearchText (ripgrep)', () => {
  it('treats pattern as literal (-F), not regex', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-lit-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(
      path.join(root, 'sample.txt'),
      ['hello world', 'foo(a+b)c', 'hello world'].join('\n'),
      'utf8',
    );
    const ctx = baseCtx(root);
    const out = await runSearchText(ctx, { pattern: '(a+b)' });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.line).toBe(2);
    expect(out.matches[0]?.matchText).toBe('(a+b)');
    expect(out.matches[0]?.snippet).toContain('foo');
  });

  it('sets truncated and match_limit when maxResults is reached', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cap-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'm.txt'), 'x\nx\nx\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchText(ctx, { pattern: 'x', maxResults: 2 });
    expect(out.matches).toHaveLength(2);
    expect(out.truncated).toBe(true);
    expect(out.truncationReason).toBe('match_limit');
  });

  it('honors includeGlob and caseSensitive: false', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-glob-'));
    const root = await realpath(path.resolve(tmp));
    await mkdir(path.join(root, 'src'), { recursive: true });
    await writeFile(path.join(root, 'src', 'needle.ts'), 'CamelCaseToken\n', 'utf8');
    await writeFile(path.join(root, 'skip.txt'), 'camelcasetoken\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchText(ctx, {
      pattern: 'camelcasetoken',
      includeGlob: ['*.ts'],
      caseSensitive: false,
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.path.replaceAll(path.sep, '/')).toMatch(/src\/needle\.ts$/);
  });
});
