import { z } from 'zod';

const schemaVersion = z.literal(1);

const backendSchema = z.enum(['rg', 'grep']);

const truncationReasonSchema = z.enum([
  'output_byte_limit',
  'match_limit',
  'timeout',
  'line_parse_limit',
]);

const matchRecordSchema = z.object({
  path: z.string(),
  line: z.number().int().nonnegative(),
  column: z.number().int().positive().optional(),
  matchText: z.string(),
  snippet: z.string(),
});

const fileAggregationSchema = z.object({
  path: z.string(),
  matchCount: z.number().int().nonnegative(),
});

/** Shared across all four tools (schema v1). */
const rgMcpResultSharedSchema = z.object({
  schemaVersion,
  backend: backendSchema,
  rootsSearched: z.array(z.string()),
  pattern: z.string(),
  includePatterns: z.array(z.string()).optional(),
  excludePatterns: z.array(z.string()).optional(),
  pathScope: z.string().optional(),
  totalMatchCount: z.number().int().nonnegative(),
  truncated: z.boolean(),
  truncationReason: truncationReasonSchema.optional(),
  warnings: z.array(z.string()),
  completedSuccessfully: z.boolean(),
});

export const searchTextOutputSchema = rgMcpResultSharedSchema.extend({
  tool: z.literal('search_text'),
  queryMode: z.literal('text'),
  matches: z.array(matchRecordSchema),
  perFile: z.array(fileAggregationSchema).optional(),
});

export const searchRegexOutputSchema = rgMcpResultSharedSchema.extend({
  tool: z.literal('search_regex'),
  queryMode: z.literal('regex'),
  matches: z.array(matchRecordSchema),
  perFile: z.array(fileAggregationSchema).optional(),
});

export const countMatchesOutputSchema = rgMcpResultSharedSchema.extend({
  tool: z.literal('count_matches'),
  queryMode: z.enum(['text', 'regex']),
  groupByFile: z.boolean(),
  filesWithMatches: z.number().int().nonnegative(),
  byFile: z.array(fileAggregationSchema),
});

export const searchInFilesOutputSchema = rgMcpResultSharedSchema.extend({
  tool: z.literal('search_in_files'),
  queryMode: z.enum(['text', 'regex']),
  fileIncludeGlobs: z.array(z.string()),
  matches: z.array(matchRecordSchema),
  perFile: z.array(fileAggregationSchema).optional(),
});

export type SearchTextOutput = z.infer<typeof searchTextOutputSchema>;
export type SearchRegexOutput = z.infer<typeof searchRegexOutputSchema>;
export type CountMatchesOutput = z.infer<typeof countMatchesOutputSchema>;
export type SearchInFilesOutput = z.infer<typeof searchInFilesOutputSchema>;
