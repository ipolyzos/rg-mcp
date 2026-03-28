/**
 * Category: search_in_files behavior (ripgrep). Requires `rg` on PATH.
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runSearchInFiles } from '../../src/lib/search-in-files-run.js';
import { isRipgrepAvailable } from '../../src/lib/process.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';
import { makeToolContext } from '../helpers/context.js';

const hasRg = await isRipgrepAvailable();

describe.skipIf(!hasRg)('search_in_files (fixture workspace)', () => {
  it('scopes to typescript globs', async () => {
    const root = await realpath(FIXTURE_WORKSPACE_ROOT);
    const ctx = makeToolContext(root, 'rg');
    const out = await runSearchInFiles(ctx, {
      pattern: 'FIXTURE_FILE_TYPESCRIPT',
      queryMode: 'text',
      fileIncludeGlobs: ['**/*.ts'],
    });
    expect(out.completedSuccessfully).toBe(true);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]?.path.replaceAll('\\', '/')).toMatch(/app\.ts$/);
  });
});
