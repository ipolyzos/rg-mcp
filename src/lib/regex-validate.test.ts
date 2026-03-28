import { describe, it, expect } from 'vitest';
import { RegexValidationError, validateSearchRegexPattern } from './regex-validate.js';

describe('validateSearchRegexPattern', () => {
  it('accepts a simple pattern', () => {
    expect(() => validateSearchRegexPattern('foo', false)).not.toThrow();
  });

  it('rejects NUL', () => {
    expect(() => validateSearchRegexPattern('a\0b', false)).toThrow(RegexValidationError);
  });

  it('rejects raw newlines unless multiline', () => {
    expect(() => validateSearchRegexPattern('a\nb', false)).toThrow(RegexValidationError);
    expect(() => validateSearchRegexPattern('a\nb', true)).not.toThrow();
  });

  it('rejects invalid JS RegExp (best-effort)', () => {
    expect(() => validateSearchRegexPattern('(', false)).toThrow(RegexValidationError);
  });
});
