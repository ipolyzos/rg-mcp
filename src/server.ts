import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { resolveSearchBackend } from './lib/backend.js';
import type { RgMcpConfig } from './types.js';
import { registerSearchTools } from './tools/register-tools.js';

export async function createMcpServer(
  config: RgMcpConfig,
  version: string,
): Promise<McpServer> {
  const backend = await resolveSearchBackend(config.backend);
  const server = new McpServer(
    {
      name: 'rg-mcp',
      version,
    },
    {
      instructions:
        'Read-only search in allowed filesystem roots: search_text, search_regex, count_matches, search_in_files. Uses ripgrep when available; grep fallback possible.',
    },
  );
  registerSearchTools(server, { config, backend });
  return server;
}
