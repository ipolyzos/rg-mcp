/**
 * Category: search_text behavior (ripgrep). Requires `rg` on PATH.
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runSearchText } from '../../src/lib/literal-search.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('search_text (fixture workspace)', () => {
  it('finds a fixed string across files', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runSearchText(ctx, { pattern: 'FIXTURE_LITERAL_XYZ' });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.totalMatchCount).toBeGreaterThanOrEqual(2);
    const paths = out.matches.map((m) => m.path.replaceAll('\\', '/'));
    expect(paths.some((p) => p.includes('src/app.ts'))).toBe(true);
  });

  it('respects includeGlob narrowing', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runSearchText(ctx, {
      pattern: 'FIXTURE_LITERAL_XYZ',
      includeGlob: ['**/*.ts'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches.every((m) => m.path.endsWith('.ts') || m.path.includes('.ts'))).toBe(true);
    expect(out.matches.some((m) => m.path.includes('skip.log'))).toBe(false);
  });
});
