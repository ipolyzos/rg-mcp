/**
 * Category: search_regex behavior (ripgrep). Requires `rg` on PATH.
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runSearchRegex } from '../../src/lib/regex-search.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('search_regex (fixture workspace)', () => {
  it('matches with Rust-regex digit class', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runSearchRegex(ctx, { pattern: 'code\\s+\\d+' });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches.length).toBeGreaterThanOrEqual(1);
    expect(out.matches[0]?.snippet).toContain('42');
  });
});
