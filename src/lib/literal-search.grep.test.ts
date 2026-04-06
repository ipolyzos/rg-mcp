import { mkdir, mkdtemp } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ToolContext } from '../types.js';
import { runSearchText } from './literal-search.js';

describe('runSearchText (GNU grep constraints)', () => {
  it('rejects includeHidden when backend is grep', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-gsh-'));
    const ctx: ToolContext = {
      config: {
        roots: [path.resolve(root)],
        maxResults: 50,
        maxFileBytes: 1024 * 1024,
        maxSnippetLength: 120,
        backend: 'grep',
        processTimeoutMs: 10_000,
        maxOutputBytes: 1024 * 1024,
      },
      backend: 'grep',
      grepCapabilities: { isGnuGrep: true, versionLine: 'grep (GNU grep) 9' },
    };
    await mkdir(path.join(root, 's'), { recursive: true });
    const out = await runSearchText(ctx, { pattern: 'x', includeHidden: true });
    expect(out.completedSuccessfully).toBe(false);
    expect(out.matches).toHaveLength(0);
    expect(out.warnings.some((w) => w.includes('includeHidden'))).toBe(true);
  });
});
