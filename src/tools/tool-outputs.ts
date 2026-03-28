import { z } from 'zod';

const publicBackend = z.enum(['ripgrep', 'grep']);

const matchSnippetSchema = z.object({
  path: z.string(),
  line: z.number().int().nonnegative(),
  column: z.number().int().positive().optional(),
  text: z.string(),
});

const metaSchema = z.object({
  backend: publicBackend,
  truncated: z.boolean(),
  truncateReason: z
    .enum(['output_byte_limit', 'match_limit', 'timeout', 'line_parse_limit'])
    .optional(),
  warnings: z.array(z.string()),
  durationMs: z.number().nonnegative().optional(),
});

export const searchTextOutputSchema = z.object({
  kind: z.literal('search_text'),
  ...metaSchema.shape,
  pattern: z.string(),
  matches: z.array(matchSnippetSchema),
});

export const searchRegexOutputSchema = z.object({
  kind: z.literal('search_regex'),
  ...metaSchema.shape,
  pattern: z.string(),
  matches: z.array(matchSnippetSchema),
});

export const fileCountSchema = z.object({
  path: z.string(),
  count: z.number().int().nonnegative(),
});

export const countMatchesOutputSchema = z.object({
  kind: z.literal('count_matches'),
  ...metaSchema.shape,
  pattern: z.string(),
  groupByFile: z.boolean(),
  byFile: z.array(fileCountSchema),
  totalMatches: z.number().int().nonnegative(),
});

export const searchInFilesOutputSchema = z.object({
  kind: z.literal('search_in_files'),
  ...metaSchema.shape,
  pattern: z.string(),
  fileIncludeGlobs: z.array(z.string()),
  pathFilter: z.string().optional(),
  matches: z.array(matchSnippetSchema),
});

export type SearchTextOutput = z.infer<typeof searchTextOutputSchema>;
export type SearchRegexOutput = z.infer<typeof searchRegexOutputSchema>;
export type CountMatchesOutput = z.infer<typeof countMatchesOutputSchema>;
export type SearchInFilesOutput = z.infer<typeof searchInFilesOutputSchema>;
