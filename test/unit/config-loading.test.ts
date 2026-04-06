/**
 * Category: config loading (env + JSON merge).
 */
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, parseAllowedRootsList } from '../../src/lib/config.js';

describe('parseAllowedRootsList', () => {
  it('trims and drops empty segments', () => {
    expect(parseAllowedRootsList(' /a , /b ')).toEqual(['/a', '/b']);
  });
});

describe('loadConfig', () => {
  let snapshot: NodeJS.ProcessEnv;

  beforeEach(() => {
    snapshot = { ...process.env };
  });

  afterEach(() => {
    process.env = { ...snapshot };
  });

  it('rejects invalid TEXT_SEARCH_MCP_BACKEND', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cfg-be-'));
    await mkdir(root, { recursive: true });
    delete process.env.TEXT_SEARCH_MCP_CONFIG;
    delete process.env.RG_MCP_CONFIG;
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = root;
    process.env.TEXT_SEARCH_MCP_BACKEND = 'fish';
    await expect(loadConfig()).rejects.toBeInstanceOf(ConfigError);
  });

  it('loads backend from JSON when env unset', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cfg-json-'));
    const repo = path.join(dir, 'repo');
    await mkdir(repo, { recursive: true });
    const cfgPath = path.join(dir, 'cfg.json');
    await writeFile(
      cfgPath,
      JSON.stringify({ allowedRoots: [repo], backend: 'auto' }),
      'utf8',
    );
    process.env.TEXT_SEARCH_MCP_CONFIG = cfgPath;
    delete process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS;
    delete process.env.TEXT_SEARCH_MCP_ROOTS;
    delete process.env.RG_MCP_ALLOWED_ROOTS;
    delete process.env.RG_MCP_ROOTS;
    const c = await loadConfig();
    expect(c.backend).toBe('auto');
    await rm(dir, { recursive: true, force: true });
  });
});
