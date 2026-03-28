import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  let snapshot: NodeJS.ProcessEnv;

  beforeEach(() => {
    snapshot = { ...process.env };
  });

  afterEach(() => {
    process.env = { ...snapshot };
  });

  it('reads roots from RG_MCP_ROOTS', async () => {
    delete process.env.RG_MCP_CONFIG;
    process.env.RG_MCP_ROOTS = path.join(os.tmpdir(), 'a') + ',' + path.join(os.tmpdir(), 'b');
    const c = await loadConfig();
    expect(c.roots).toEqual([
      path.resolve(path.join(os.tmpdir(), 'a')),
      path.resolve(path.join(os.tmpdir(), 'b')),
    ]);
  });

  it('loads JSON file and merges env overrides', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-cfg-'));
    const cfgPath = path.join(dir, 'cfg.json');
    await writeFile(
      cfgPath,
      JSON.stringify({
        roots: [path.join(dir, 'repo')],
        maxResults: 50,
        backend: 'auto',
      }),
      'utf8',
    );
    process.env.RG_MCP_CONFIG = cfgPath;
    process.env.RG_MCP_MAX_RESULTS = '99';
    delete process.env.RG_MCP_ROOTS;
    const c = await loadConfig();
    expect(c.maxResults).toBe(99);
    expect(c.roots).toEqual([path.resolve(path.join(dir, 'repo'))]);
    await rm(dir, { recursive: true, force: true });
  });

  it('fails when roots are missing', async () => {
    delete process.env.RG_MCP_CONFIG;
    delete process.env.RG_MCP_ROOTS;
    await expect(loadConfig()).rejects.toThrow(/roots/i);
  });
});
