import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { resolveSearchBackend } from './lib/backend.js';
import { assertGnuGrepWhenUsingGrepBackend } from './lib/grep-capabilities.js';
import type { RgMcpConfig } from './types.js';
import { registerSearchTools } from './tools/register-tools.js';

export async function createMcpServer(
  config: RgMcpConfig,
  version: string,
): Promise<McpServer> {
  const backend = await resolveSearchBackend(config.backend);
  const grepCapabilities = await assertGnuGrepWhenUsingGrepBackend(backend);
  const server = new McpServer(
    {
      name: 'rg-mcp',
      version,
    },
    {
      instructions:
        'Read-only search in allowed roots: search_text, search_regex, count_matches, search_in_files. Prefers ripgrep (rg); uses GNU grep only when rg is unavailable and RG_MCP_BACKEND allows grep. Regex tools require rg. See README for rg vs grep capability matrix.',
    },
  );
  registerSearchTools(server, { config, backend, grepCapabilities });
  return server;
}
