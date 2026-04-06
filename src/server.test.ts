import { describe, expect, it } from 'vitest';
import { MCP_SERVER_NAME } from './server.js';

describe('MCP server metadata', () => {
  it('registers under text-search-mcp for MCP clients', () => {
    expect(MCP_SERVER_NAME).toBe('text-search-mcp');
  });
});
