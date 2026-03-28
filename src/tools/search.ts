import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ResolvedSearchBackend, RgMcpConfig, SearchMatch } from '../types.js';
import { ConfigError } from '../lib/config.js';
import {
  formatRipgrepMaxFilesize,
  parseGrepOutput,
  parseRipgrepJsonStream,
  summarizeProcessDiagnostics,
} from '../lib/output.js';
import { PathError, resolveSearchTargets } from '../lib/paths.js';
import { commandAvailable, runProcess } from '../lib/process.js';

const matchSchema = z.object({
  path: z.string(),
  line: z.number(),
  text: z.string(),
});

const searchToolOutputSchema = z.object({
  backend: z.enum(['rg', 'grep']),
  matches: z.array(matchSchema),
  truncated: z.boolean(),
  truncateReason: z.string().optional(),
  diagnostics: z.array(z.string()).optional(),
});

type SearchToolOutput = z.infer<typeof searchToolOutputSchema>;

const inputSchema = z.object({
  pattern: z.string().min(1).max(2000),
  path: z.string().optional(),
  includeGlob: z.array(z.string().min(1).max(256)).max(32).optional(),
  caseSensitive: z.boolean().optional(),
  fixedStrings: z.boolean().optional(),
});

export async function resolveSearchBackend(
  preference: RgMcpConfig['backend'],
): Promise<ResolvedSearchBackend> {
  if (preference === 'rg') {
    if (!(await commandAvailable('rg'))) {
      throw new ConfigError('backend is rg but ripgrep (rg) is not on PATH');
    }
    return 'rg';
  }
  if (preference === 'grep') {
    if (!(await commandAvailable('grep'))) {
      throw new ConfigError('backend is grep but grep is not on PATH');
    }
    return 'grep';
  }
  if (await commandAvailable('rg')) return 'rg';
  if (await commandAvailable('grep')) return 'grep';
  throw new ConfigError('auto backend needs ripgrep (rg) or grep on PATH');
}

function buildRipgrepArgs(params: {
  readonly pattern: string;
  readonly targets: readonly string[];
  readonly config: RgMcpConfig;
  readonly caseSensitive: boolean;
  readonly fixedStrings: boolean;
  readonly globs: readonly string[] | undefined;
}): string[] {
  const args: string[] = [
    '--json',
    '--max-filesize',
    formatRipgrepMaxFilesize(params.config.maxFileBytes),
    '--max-columns-preview',
    String(Math.max(32, params.config.maxSnippetLength)),
    '--threads',
    '2',
  ];
  if (!params.caseSensitive) args.push('-i');
  if (params.fixedStrings) args.push('-F');
  if (params.globs !== undefined) {
    for (const g of params.globs) {
      args.push('--glob', g);
    }
  }
  args.push('--', params.pattern, ...params.targets);
  return args;
}

function buildGrepArgs(params: {
  readonly pattern: string;
  readonly targets: readonly string[];
  readonly caseSensitive: boolean;
  readonly fixedStrings: boolean;
  readonly globs: readonly string[] | undefined;
}): string[] {
  const args: string[] = ['-RIn', '--binary-files=without-match', '--exclude-dir', '.git'];
  if (!params.caseSensitive) args.push('-i');
  if (params.fixedStrings) args.push('-F');
  if (params.globs !== undefined) {
    for (const g of params.globs) {
      args.push('--include', g);
    }
  }
  args.push('-e', params.pattern, ...params.targets);
  return args;
}

function buildOutput(
  backend: ResolvedSearchBackend,
  matches: SearchMatch[],
  truncated: boolean,
  truncateReason: string | undefined,
  diagnostics: string[],
): SearchToolOutput {
  const base: SearchToolOutput = {
    backend,
    matches,
    truncated,
    truncateReason,
  };
  if (diagnostics.length > 0) {
    return { ...base, diagnostics };
  }
  return base;
}

export function registerSearchTool(
  server: McpServer,
  config: RgMcpConfig,
  backend: ResolvedSearchBackend,
): void {
  server.registerTool(
    'code_search',
    {
      title: 'Search text in allowed roots',
      description:
        'Read-only search using ripgrep or grep inside configured roots. Paths must stay within allowed directories.',
      inputSchema,
      outputSchema: searchToolOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const parsed = inputSchema.safeParse(args);
      if (!parsed.success) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'invalid arguments',
                details: parsed.error.issues,
              }),
            },
          ],
        };
      }

      const { pattern, path: subPath, includeGlob, caseSensitive, fixedStrings } = parsed.data;
      const caseSens = caseSensitive ?? false;
      const fixed = fixedStrings ?? false;

      try {
        const targets = await resolveSearchTargets(config.roots, subPath);

        const proc =
          backend === 'rg'
            ? await runProcess({
                command: 'rg',
                args: buildRipgrepArgs({
                  pattern,
                  targets,
                  config,
                  caseSensitive: caseSens,
                  fixedStrings: fixed,
                  globs: includeGlob,
                }),
                timeoutMs: config.processTimeoutMs,
                maxStdoutBytes: config.maxOutputBytes,
                maxStderrBytes: 65_536,
              })
            : await runProcess({
                command: 'grep',
                args: buildGrepArgs({
                  pattern,
                  targets,
                  caseSensitive: caseSens,
                  fixedStrings: fixed,
                  globs: includeGlob,
                }),
                timeoutMs: config.processTimeoutMs,
                maxStdoutBytes: config.maxOutputBytes,
                maxStderrBytes: 65_536,
              });

        const successExit = proc.exitCode === 0 || proc.exitCode === 1;
        const diag = summarizeProcessDiagnostics(proc);
        if (proc.timedOut) {
          const out = buildOutput(backend, [], true, 'search timed out', diag);
          return {
            content: [{ type: 'text', text: JSON.stringify(out) }],
            structuredContent: out,
          };
        }

        if (!successExit && backend === 'rg') {
          const out = buildOutput(backend, [], false, undefined, [
            ...diag,
            `ripgrep exited with code ${proc.exitCode === null ? 'unknown' : String(proc.exitCode)}`,
          ]);
          return {
            content: [{ type: 'text', text: JSON.stringify(out) }],
            structuredContent: out,
          };
        }

        if (!successExit && backend === 'grep') {
          const out = buildOutput(backend, [], false, undefined, [
            ...diag,
            `grep exited with code ${proc.exitCode === null ? 'unknown' : String(proc.exitCode)}`,
          ]);
          return {
            content: [{ type: 'text', text: JSON.stringify(out) }],
            structuredContent: out,
          };
        }

        const parsedOut =
          backend === 'rg'
            ? parseRipgrepJsonStream(proc.stdout, config.maxResults, config.maxSnippetLength)
            : parseGrepOutput(proc.stdout, config.maxResults, config.maxSnippetLength);

        const truncated = parsedOut.truncated || proc.stdoutTruncated;

        const truncateReason = truncated
          ? proc.stdoutTruncated
            ? 'output or match limit reached'
            : 'match limit reached'
          : undefined;

        const out = buildOutput(
          backend,
          parsedOut.matches,
          truncated,
          truncateReason,
          diag,
        );

        return {
          content: [{ type: 'text', text: JSON.stringify(out) }],
          structuredContent: out,
        };
      } catch (e) {
        const message = e instanceof PathError ? e.message : e instanceof Error ? e.message : String(e);
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: message }) }],
        };
      }
    },
  );
}
