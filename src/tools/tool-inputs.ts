import { z } from 'zod';
import { isUnsafeRelativeGlob, isUnsafeRelativeUserPath } from '../lib/input-validation.js';

const MAX_PATTERN = 2000;
const MAX_GLOBS = 32;
const MAX_GLOB_LEN = 256;

const globList = z
  .array(z.string().min(1).max(MAX_GLOB_LEN))
  .max(MAX_GLOBS)
  .optional()
  .superRefine((list, ctx) => {
    if (!list) return;
    for (const [i, g] of list.entries()) {
      if (isUnsafeRelativeGlob(g)) {
        ctx.addIssue({
          code: 'custom',
          message: `glob at index ${String(i)} must be relative (no leading / or \\), and must not contain ..`,
          path: [i],
        });
      }
    }
  });

const optionalRelativePath = z
  .string()
  .min(1)
  .max(4096)
  .optional()
  .superRefine((p, ctx) => {
    if (p === undefined) return;
    if (isUnsafeRelativeUserPath(p)) {
      ctx.addIssue({
        code: 'custom',
        message:
          'path must be relative to a configured root: no .. segments, no absolute paths (including Windows drive or UNC prefixes).',
      });
    }
  });

/** Optional cap per request; cannot exceed server `TEXT_SEARCH_MCP_MAX_RESULTS` (applied in handler). */
const optionalMaxResults = z.number().int().positive().max(500_000).optional();

export const searchTextInputSchema = z.object({
  pattern: z.string().min(1).max(MAX_PATTERN),
  /**
   * Scope to one configured allowed root (canonical path as in `TEXT_SEARCH_MCP_ALLOWED_ROOTS`).
   * Omit to search all configured roots.
   */
  root: z.string().min(1).max(4096).optional(),
  path: optionalRelativePath,
  includeGlob: globList,
  excludeGlob: globList,
  /** Omit or true: case-sensitive (default). Set false for ASCII case-insensitive search (`rg -i`). */
  caseSensitive: z.boolean().optional(),
  /** When true, search hidden files and directories (`rg --hidden`). */
  includeHidden: z.boolean().optional(),
  /** Max matches to return; server config remains the hard ceiling. */
  maxResults: optionalMaxResults,
});

export const searchRegexInputSchema = z.object({
  pattern: z.string().min(1).max(MAX_PATTERN),
  root: z.string().min(1).max(4096).optional(),
  path: optionalRelativePath,
  includeGlob: globList,
  excludeGlob: globList,
  caseSensitive: z.boolean().optional(),
  includeHidden: z.boolean().optional(),
  maxResults: optionalMaxResults,
  /**
   * When true, enables ripgrep multiline search (`-U`) and dot-all (`--multiline-dotall`).
   * Omit/false keeps line-oriented mode; raw `\\n` / `\\r` in the pattern string are rejected unless this is true.
   */
  multiline: z.boolean().optional(),
});

export const countMatchesInputSchema = z.object({
  pattern: z.string().min(1).max(MAX_PATTERN),
  root: z.string().min(1).max(4096).optional(),
  path: optionalRelativePath,
  includeGlob: globList,
  excludeGlob: globList,
  caseSensitive: z.boolean().optional(),
  includeHidden: z.boolean().optional(),
  /** Literal (`-F`) vs Rust regex (`--engine default`, not PCRE2). */
  queryMode: z.enum(['text', 'regex']).optional().default('text'),
  /** When false, only global totals are produced (ripgrep `--stats --quiet`; smaller stdout). */
  groupByFile: z.boolean().optional().default(true),
});

const extensionList = z
  .array(z.string().min(1).max(32))
  .max(24)
  .optional()
  .superRefine((list, ctx) => {
    if (!list) return;
    for (const [i, x] of list.entries()) {
      const e = x.startsWith('.') ? x.slice(1) : x;
      if (!/^[a-zA-Z0-9+.-]+$/.test(e)) {
        ctx.addIssue({
          code: 'custom',
          message: `extensions[${String(i)}] must be a safe extension token (optionally leading dot)`,
          path: [i],
        });
      }
    }
  });

const explicitFilesList = z
  .array(z.string().min(1).max(4096))
  .max(512)
  .optional()
  .superRefine((list, ctx) => {
    if (!list) return;
    for (const [i, p] of list.entries()) {
      if (isUnsafeRelativeUserPath(p)) {
        ctx.addIssue({
          code: 'custom',
          message: `explicitFiles[${String(i)}] must be relative under an allowed root (no .., absolute, drive, or UNC paths).`,
          path: [i],
        });
      }
    }
  });

export const searchInFilesInputSchema = z
  .object({
    pattern: z.string().min(1).max(MAX_PATTERN),
    queryMode: z.enum(['text', 'regex']).optional().default('text'),
    root: z.string().min(1).max(4096).optional(),
    /** Relative ripgrep include globs. Ignored when explicitFiles is non-empty. */
    fileIncludeGlobs: z.array(z.string().min(1).max(MAX_GLOB_LEN)).max(MAX_GLOBS).optional(),
    /** Derived deterministic globs *.ext (merged with fileIncludeGlobs). Ignored when explicitFiles is set. */
    extensions: extensionList,
    /** Explicit relative files under allowed roots; search is restricted to this sorted list. */
    explicitFiles: explicitFilesList,
    pathFilter: optionalRelativePath,
    excludeGlob: globList,
    caseSensitive: z.boolean().optional(),
    includeHidden: z.boolean().optional(),
    maxResults: optionalMaxResults,
    multiline: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.fileIncludeGlobs) {
      for (const [i, g] of data.fileIncludeGlobs.entries()) {
        if (isUnsafeRelativeGlob(g)) {
          ctx.addIssue({
            code: 'custom',
            message: `fileIncludeGlobs[${String(i)}] must be relative (no leading / or \\), and must not contain ..`,
            path: ['fileIncludeGlobs', i],
          });
        }
      }
    }
    const hasGlobs = (data.fileIncludeGlobs?.length ?? 0) > 0;
    const hasExt = (data.extensions?.length ?? 0) > 0;
    const hasExplicit = (data.explicitFiles?.length ?? 0) > 0;
    if (!hasGlobs && !hasExt && !hasExplicit) {
      ctx.addIssue({
        code: 'custom',
        message:
          'Provide at least one of fileIncludeGlobs, extensions, or explicitFiles to define which files are searched.',
      });
    }
  });

export type SearchTextInput = z.infer<typeof searchTextInputSchema>;
export type SearchRegexInput = z.infer<typeof searchRegexInputSchema>;
export type CountMatchesInput = z.infer<typeof countMatchesInputSchema>;
export type SearchInFilesInput = z.infer<typeof searchInFilesInputSchema>;
