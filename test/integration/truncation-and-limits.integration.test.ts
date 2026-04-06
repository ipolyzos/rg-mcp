/**
 * Category: truncation and max result handling. Requires `rg` on PATH.
 */
import { mkdtemp, realpath, writeFile, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSearchText } from '../../src/lib/literal-search.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('truncation / maxResults', () => {
  it('sets hitResultCap when maxResults is reached', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-trunc-'));
    const root = await realpath(tmp);
    await writeFile(path.join(root, 'many.txt'), ['REP_LINE', 'REP_LINE', 'REP_LINE'].join('\n'), 'utf8');
    const ctx = makeToolContext(root, 'rg', { maxResults: 100 });
    const out = await runSearchText(ctx, { pattern: 'REP_LINE', maxResults: 2 });
    expect(out.matches).toHaveLength(2);
    expect(out.truncated).toBe(true);
    expect(out.truncationReason).toBe('match_limit');
    await rm(tmp, { recursive: true, force: true });
  });
});
