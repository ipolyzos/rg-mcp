import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { resolveSearchBackend } from './lib/backend.js';
import { assertGnuGrepWhenUsingGrepBackend } from './lib/grep-capabilities.js';
import type { TextSearchMcpConfig } from './types.js';
import { registerSearchTools } from './tools/register-tools.js';

/** MCP `serverInfo.name` for host discovery and logging. */
export const MCP_SERVER_NAME = 'text-search-mcp' as const;

export async function createMcpServer(
  config: TextSearchMcpConfig,
  version: string,
): Promise<McpServer> {
  const backend = await resolveSearchBackend(config.backend);
  const grepCapabilities = await assertGnuGrepWhenUsingGrepBackend(backend);
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version,
    },
    {
      instructions:
        'Read-only search in allowed roots: search_text, search_regex, count_matches, search_in_files. Prefers ripgrep (rg); uses GNU grep only when rg is unavailable and TEXT_SEARCH_MCP_BACKEND (legacy RG_MCP_BACKEND) allows grep. Regex tools require rg. See README for ripgrep vs grep capability matrix.',
    },
  );
  registerSearchTools(server, { config, backend, grepCapabilities });
  return server;
}
