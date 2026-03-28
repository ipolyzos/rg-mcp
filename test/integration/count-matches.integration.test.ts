/**
 * Category: count_matches behavior (ripgrep). Requires `rg` on PATH.
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runCountMatches } from '../../src/lib/count-matches-run.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('count_matches (fixture workspace)', () => {
  it('groups by file in text mode', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runCountMatches(ctx, {
      pattern: 'FIXTURE_LITERAL_XYZ',
      queryMode: 'text',
      groupByFile: true,
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.totalMatchCount).toBeGreaterThanOrEqual(2);
    expect(out.byFile.length).toBeGreaterThanOrEqual(1);
  });
});
