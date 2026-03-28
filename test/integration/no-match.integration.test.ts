/**
 * Category: no-match behavior (exit 1 from rg is success). Requires `rg` on PATH.
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runSearchText } from '../../src/lib/literal-search.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('no-match (fixture workspace)', () => {
  it('returns zero matches with completedSuccessfully true', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runSearchText(ctx, { pattern: 'ZZZ_NO_MATCH_TOKEN_EXISTENTIAL' });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(0);
    expect(out.totalMatchCount).toBe(0);
    expect(out.truncated).toBe(false);
  });
});
