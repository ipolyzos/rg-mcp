import { describe, expect, it } from 'vitest';
import { isUnsafeRelativeGlob, isUnsafeRelativeUserPath } from '../../src/lib/input-validation.js';
import { searchInFilesInputSchema } from '../../src/tools/tool-inputs.js';

describe('input-validation helpers', () => {
  it('flags unsafe globs', () => {
    expect(isUnsafeRelativeGlob('**/*.ts')).toBe(false);
    expect(isUnsafeRelativeGlob('/etc/passwd')).toBe(true);
    expect(isUnsafeRelativeGlob('foo/../bar')).toBe(true);
  });

  it('flags unsafe user paths including Windows anchors', () => {
    expect(isUnsafeRelativeUserPath('src/app.ts')).toBe(false);
    expect(isUnsafeRelativeUserPath('C:\\Windows')).toBe(true);
    expect(isUnsafeRelativeUserPath('\\\\server\\share')).toBe(true);
  });
});

describe('searchInFilesInputSchema fileIncludeGlobs', () => {
  it('rejects traversal in fileIncludeGlobs', () => {
    const r = searchInFilesInputSchema.safeParse({
      pattern: 'x',
      fileIncludeGlobs: ['**/*.ts', '../secrets/*.txt'],
    });
    expect(r.success).toBe(false);
  });
});
