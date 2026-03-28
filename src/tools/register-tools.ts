import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodError } from 'zod';
import type { ToolContext } from '../types.js';
import { executeCountMatches } from './handlers/count-matches.js';
import { executeSearchInFiles } from './handlers/search-in-files.js';
import { executeSearchRegex } from './handlers/search-regex.js';
import { executeSearchText } from './handlers/search-text.js';
import {
  countMatchesInputSchema,
  searchInFilesInputSchema,
  searchRegexInputSchema,
  searchTextInputSchema,
} from './tool-inputs.js';
import {
  countMatchesOutputSchema,
  searchInFilesOutputSchema,
  searchRegexOutputSchema,
  searchTextOutputSchema,
} from './tool-outputs.js';

function invalidArguments(error: ZodError) {
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: 'invalid_arguments', details: error.issues }, null, 0),
      },
    ],
  };
}

function executionFailed(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: 'execution_failed', message }),
      },
    ],
  };
}

function ok<S extends Record<string, unknown>>(structured: S) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structured) }],
    structuredContent: structured,
  };
}

export function registerSearchTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'search_text',
    {
      title: 'Literal text search',
      description:
        'Fixed-string search (`rg -F` / `grep -F`) within allowed roots. Optional root scope, globs, case fold (`caseSensitive: false`), hidden files (`includeHidden`), and per-request `maxResults` (capped by server config).',
      inputSchema: searchTextInputSchema,
      outputSchema: searchTextOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = searchTextInputSchema.safeParse(args);
      if (!parsed.success) return invalidArguments(parsed.error);
      try {
        return ok(await executeSearchText(ctx, parsed.data));
      } catch (e) {
        return executionFailed(e);
      }
    },
  );

  server.registerTool(
    'search_regex',
    {
      title: 'Regular expression search',
      description:
        'Regex search via ripgrep `--engine default` (Rust regex, JSON output). Optional: root, path, globs, caseSensitive, includeHidden, maxResults (capped by server), multiline (`-U` + --multiline-dotall). Requires `rg`; fails structured if server backend is grep only.',
      inputSchema: searchRegexInputSchema,
      outputSchema: searchRegexOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = searchRegexInputSchema.safeParse(args);
      if (!parsed.success) return invalidArguments(parsed.error);
      try {
        return ok(await executeSearchRegex(ctx, parsed.data));
      } catch (e) {
        return executionFailed(e);
      }
    },
  );

  server.registerTool(
    'count_matches',
    {
      title: 'Count matches',
      description:
        'Match counts via ripgrep `--count-matches` (totals-only uses `--stats --quiet`; grouped returns per-file counts). Supports queryMode text|regex, root, path, globs, caseSensitivity, includeHidden, groupByFile. Regex requires rg; grep text fallback uses `grep -Fro` (see warnings).',
      inputSchema: countMatchesInputSchema,
      outputSchema: countMatchesOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = countMatchesInputSchema.safeParse(args);
      if (!parsed.success) return invalidArguments(parsed.error);
      try {
        return ok(await executeCountMatches(ctx, parsed.data));
      } catch (e) {
        return executionFailed(e);
      }
    },
  );

  server.registerTool(
    'search_in_files',
    {
      title: 'Search within file patterns',
      description:
        'Literal search limited by file globs and optional path filter (stub: empty matches).',
      inputSchema: searchInFilesInputSchema,
      outputSchema: searchInFilesOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = searchInFilesInputSchema.safeParse(args);
      if (!parsed.success) return invalidArguments(parsed.error);
      try {
        return ok(await executeSearchInFiles(ctx, parsed.data));
      } catch (e) {
        return executionFailed(e);
      }
    },
  );
}
