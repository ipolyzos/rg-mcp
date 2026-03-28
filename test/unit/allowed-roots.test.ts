/**
 * Category: allowed root validation (directories only, canonical paths).
 */
import { realpath } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { ConfigError, normalizeAllowedRoots } from '../../src/lib/config.js';
import { FIXTURE_WORKSPACE_ROOT } from '../helpers/fixtures.js';

describe('normalizeAllowedRoots', () => {
  it('accepts the bundled fixture workspace directory', async () => {
    const canon = await realpath(FIXTURE_WORKSPACE_ROOT);
    const roots = await normalizeAllowedRoots([FIXTURE_WORKSPACE_ROOT]);
    expect(roots).toEqual([canon]);
  });

  it('rejects a file path', async () => {
    await expect(normalizeAllowedRoots([FIXTURE_WORKSPACE_ROOT + '/src/app.ts'])).rejects.toBeInstanceOf(
      ConfigError,
    );
  });
});
