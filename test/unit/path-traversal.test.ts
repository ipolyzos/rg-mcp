/**
 * Category: path traversal / unsafe relative paths rejected before spawn.
 */
import { describe, expect, it } from 'vitest';
import { PathError, assertRelativeSearchPath } from '../../src/lib/paths.js';

describe('assertRelativeSearchPath', () => {
  it('rejects parent segments and absolute paths', () => {
    expect(() => {
      assertRelativeSearchPath('../etc/passwd');
    }).toThrow(PathError);
    expect(() => {
      assertRelativeSearchPath('a/../../outside');
    }).toThrow(PathError);
    expect(() => {
      assertRelativeSearchPath('/abs');
    }).toThrow(PathError);
  });

  it('allows normal repo-relative segments', () => {
    expect(() => {
      assertRelativeSearchPath('src/app.ts');
    }).not.toThrow();
    expect(() => {
      assertRelativeSearchPath('nested/dir/file.txt');
    }).not.toThrow();
  });
});
