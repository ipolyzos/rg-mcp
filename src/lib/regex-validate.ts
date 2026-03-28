/**
 * Pre-flight checks before spawning ripgrep for `search_regex`.
 *
 * **Important:** Ripgrep uses the Rust `regex` crate with `--engine default`, not
 * PCRE2 and not JavaScript `RegExp`. We use `new RegExp(..., 'u')` only to catch
 * obvious syntax errors early; ripgrep remains the source of truth at runtime.
 */

export class RegexValidationError extends Error {
  declare readonly name: 'RegexValidationError';
  constructor(message: string) {
    super(message);
    this.name = 'RegexValidationError';
  }
}

/** Aligned with Zod `searchRegexInputSchema` / `count_matches` pattern max. */
const MAX_REGEX_PATTERN_CHARS = 2000;

/** NUL would break argv / C strings on some platforms. */
const NUL = /\0/;

/**
 * - Rejects raw line terminators in the pattern unless `multiline` is true (matches `rg` default line mode).
 * - Rejects embedded NUL.
 * - Best-effort `RegExp` parse with the `u` (Unicode) flag to surface many syntax errors before `rg` runs.
 */
export function validateSearchRegexPattern(pattern: string, multiline: boolean): void {
  if (pattern.length > MAX_REGEX_PATTERN_CHARS) {
    throw new RegexValidationError(
      `Pattern exceeds maximum length (${String(MAX_REGEX_PATTERN_CHARS)} characters).`,
    );
  }
  if (NUL.test(pattern)) {
    throw new RegexValidationError('Pattern must not contain NUL (\\0) characters.');
  }
  if (!multiline && /[\r\n]/.test(pattern)) {
    throw new RegexValidationError(
      'Pattern contains a line terminator. Default mode is line-oriented; set multiline: true to use ripgrep -U with --multiline-dotall.',
    );
  }
  try {
    // `u` — fail on invalid Unicode escapes; closer to Unicode-aware matchers than no flag.
    new RegExp(pattern, 'u');
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    throw new RegexValidationError(
      `Pattern is not a valid JavaScript RegExp (best-effort check; ripgrep uses Rust regex): ${detail}`,
    );
  }
}
