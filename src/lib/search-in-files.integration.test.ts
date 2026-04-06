import { mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSearchInFiles } from './search-in-files-run.js';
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

describe.skipIf(!hasRg)('runSearchInFiles (ripgrep)', () => {
  it('respects fileIncludeGlobs and ignores non-matching paths', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-sif-'));
    const root = await realpath(path.resolve(tmp));
    await mkdir(path.join(root, 'src'), { recursive: true });
    await writeFile(path.join(root, 'src', 'app.ts'), 'uniqueSifToken\n', 'utf8');
    await writeFile(path.join(root, 'readme.md'), 'uniqueSifToken\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchInFiles(ctx, {
      pattern: 'uniqueSifToken',
      queryMode: 'text',
      fileIncludeGlobs: ['**/*.ts'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.path.replaceAll(path.sep, '/')).toMatch(/src\/app\.ts$/);
  });

  it('explicitFiles limits search to listed files', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-sifex-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'a.txt'), 'onlyHere\n', 'utf8');
    await writeFile(path.join(root, 'b.txt'), 'onlyHere\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchInFiles(ctx, {
      pattern: 'onlyHere',
      queryMode: 'text',
      explicitFiles: ['a.txt'],
      fileIncludeGlobs: ['**/*.txt'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.path.replaceAll(path.sep, '/')).toMatch(/a\.txt$/);
    expect(out.warnings.some((w) => w.includes('explicitFiles'))).toBe(true);
  });

  it('extensions merge into include globs', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-sifext-'));
    const root = await realpath(path.resolve(tmp));
    await writeFile(path.join(root, 'x.py'), 'extTok\n', 'utf8');
    await writeFile(path.join(root, 'x.txt'), 'extTok\n', 'utf8');
    const ctx = baseCtx(root);
    const out = await runSearchInFiles(ctx, {
      pattern: 'extTok',
      queryMode: 'text',
      extensions: ['py'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.path.replaceAll(path.sep, '/')).toMatch(/x\.py$/);
  });
});
