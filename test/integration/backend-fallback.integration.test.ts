/**
 * Category: backend fallback (GNU grep path). Unit-style assertions; no rg required.
 */
import { mkdir, mkdtemp } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSearchText } from '../../src/lib/literal-search.js';
import { runSearchRegex } from '../../src/lib/regex-search.js';
import { inferGrepCapabilitiesFromVersionOutput } from '../../src/lib/grep-capabilities.js';
import { makeToolContext } from '../helpers/context.js';

describe('backend fallback behavior', () => {
  it('rejects includeHidden when backend is grep', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-bf-g-'));
    await mkdir(path.join(root, 's'), { recursive: true });
    const ctx = makeToolContext(path.resolve(root), 'grep', undefined, {
      isGnuGrep: true,
      versionLine: 'grep (GNU grep) 3.11',
    });
    const out = await runSearchText(ctx, { pattern: 'x', includeHidden: true });
    expect(out.completedSuccessfully).toBe(false);
    expect(out.warnings.some((w) => w.toLowerCase().includes('includehidden'))).toBe(true);
  });

  it('rejects search_regex on grep backend', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-bf-rx-'));
    await mkdir(path.join(root, 's'), { recursive: true });
    const ctx = makeToolContext(path.resolve(root), 'grep', undefined, {
      isGnuGrep: true,
    });
    const out = await runSearchRegex(ctx, { pattern: '\\d+' });
    expect(out.completedSuccessfully).toBe(false);
    expect(out.warnings.some((w) => w.toLowerCase().includes('ripgrep'))).toBe(true);
  });

  it('inferGrepCapabilitiesFromVersionOutput detects GNU banner', () => {
    const c = inferGrepCapabilitiesFromVersionOutput('grep (GNU grep) 3.11', '');
    expect(c.isGnuGrep).toBe(true);
  });
});
