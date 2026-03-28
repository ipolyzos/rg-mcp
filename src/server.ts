import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RgMcpConfig } from './types.js';
import { registerSearchTool, resolveSearchBackend } from './tools/search.js';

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
        'Read-only text search in configured filesystem roots using ripgrep (rg) or grep. Paths must stay within allowed roots.',
    },
  );
  registerSearchTool(server, config, backend);
  return server;
}
