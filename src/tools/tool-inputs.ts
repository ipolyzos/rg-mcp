import { z } from 'zod';

const MAX_PATTERN = 2000;
const MAX_GLOBS = 32;
const MAX_GLOB_LEN = 256;

function unsafeGlob(g: string): boolean {
  if (g.includes('..')) return true;
  if (g.startsWith('/') || g.startsWith('\\')) return true;
  return false;
}

const globList = z
  .array(z.string().min(1).max(MAX_GLOB_LEN))
  .max(MAX_GLOBS)
  .optional()
  .superRefine((list, ctx) => {
    if (!list) return;
    for (const [i, g] of list.entries()) {
      if (unsafeGlob(g)) {
        ctx.addIssue({
          code: 'custom',
          message: `glob at index ${String(i)} must be relative and must not contain ..`,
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
    if (p.startsWith('/') || p.includes('..')) {
      ctx.addIssue({
        code: 'custom',
        message: 'path must be relative to a configured root and must not contain ..',
      });
    }
  });

/** Optional cap per request; cannot exceed server `RG_MCP_MAX_RESULTS` (applied in handler). */
const optionalMaxResults = z.number().int().positive().max(500_000).optional();

export const searchTextInputSchema = z.object({
  pattern: z.string().min(1).max(MAX_PATTERN),
  /**
   * Scope to one configured allowed root (canonical path as in `RG_MCP_ALLOWED_ROOTS`).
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

export const searchInFilesInputSchema = z.object({
  pattern: z.string().min(1).max(MAX_PATTERN),
  fileIncludeGlobs: z
    .array(z.string().min(1).max(MAX_GLOB_LEN))
    .min(1)
    .max(MAX_GLOBS)
    .superRefine((list, ctx) => {
      for (const [i, g] of list.entries()) {
        if (unsafeGlob(g)) {
          ctx.addIssue({
            code: 'custom',
            message: `fileIncludeGlobs[${String(i)}] must be relative and must not contain ..`,
            path: [i],
          });
        }
      }
    }),
  pathFilter: optionalRelativePath,
  excludeGlob: globList,
  caseSensitive: z.boolean().optional(),
});

export type SearchTextInput = z.infer<typeof searchTextInputSchema>;
export type SearchRegexInput = z.infer<typeof searchRegexInputSchema>;
export type CountMatchesInput = z.infer<typeof countMatchesInputSchema>;
export type SearchInFilesInput = z.infer<typeof searchInFilesInputSchema>;
