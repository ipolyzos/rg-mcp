import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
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
import { executionFailedPayload, invalidArgumentsPayload } from './tool-errors.js';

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
        'Fixed-string search (`rg -F` or GNU `grep -F`). Optional root scope, globs, case fold (`caseSensitive: false`), per-request `maxResults` (capped by server). `includeHidden` requires ripgrep; rejected on GNU grep fallback. Warnings document fallback limits.',
      inputSchema: searchTextInputSchema,
      outputSchema: searchTextOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = searchTextInputSchema.safeParse(args);
      if (!parsed.success) return invalidArgumentsPayload(parsed.error);
      try {
        return ok(await executeSearchText(ctx, parsed.data));
      } catch (e) {
        return executionFailedPayload(e);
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
      if (!parsed.success) return invalidArgumentsPayload(parsed.error);
      try {
        return ok(await executeSearchRegex(ctx, parsed.data));
      } catch (e) {
        return executionFailedPayload(e);
      }
    },
  );

  server.registerTool(
    'count_matches',
    {
      title: 'Count matches',
      description:
        'Match counts: ripgrep `--count-matches` / `--stats` when backend is rg. GNU grep text fallback uses `grep -Fro` (see warnings; totals-only still enumerates matches). queryMode regex and includeHidden require rg. groupByFile:false on grep is slower than rg stats.',
      inputSchema: countMatchesInputSchema,
      outputSchema: countMatchesOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = countMatchesInputSchema.safeParse(args);
      if (!parsed.success) return invalidArgumentsPayload(parsed.error);
      try {
        return ok(await executeCountMatches(ctx, parsed.data));
      } catch (e) {
        return executionFailedPayload(e);
      }
    },
  );

  server.registerTool(
    'search_in_files',
    {
      title: 'Search within file patterns',
      description:
        'Text or regex search scoped by fileIncludeGlobs, extensions, and/or explicitFiles (validated paths under roots). Optional root, pathFilter, excludeGlob, caseSensitive, includeHidden, maxResults; regex uses rg --engine default + --json (requires rg). When explicitFiles is set, globs/extensions are ignored for the search target list.',
      inputSchema: searchInFilesInputSchema,
      outputSchema: searchInFilesOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = searchInFilesInputSchema.safeParse(args);
      if (!parsed.success) return invalidArgumentsPayload(parsed.error);
      try {
        return ok(await executeSearchInFiles(ctx, parsed.data));
      } catch (e) {
        return executionFailedPayload(e);
      }
    },
  );
}
