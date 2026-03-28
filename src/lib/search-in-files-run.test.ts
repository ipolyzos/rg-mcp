import { describe, expect, it } from 'vitest';
import { extensionsToGlobs } from './search-in-files-globs.js';

describe('extensionsToGlobs', () => {
  it('sorts and normalizes leading dots', () => {
    expect(extensionsToGlobs(['ts', '.js'])).toEqual(['*.js', '*.ts']);
  });

  it('rejects invalid tokens', () => {
    expect(() => extensionsToGlobs(['foo/bar'])).toThrow(/Invalid extension/);
  });
});
