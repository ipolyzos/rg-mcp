import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, parseAllowedRootsList } from './config.js';

/** Clear env keys for both current and legacy prefixes (tests remain deterministic). */
function clearSearchMcpEnv(): void {
  /* eslint-disable @typescript-eslint/no-dynamic-delete -- selective cleanup of known keys */
  for (const k of [
    'TEXT_SEARCH_MCP_CONFIG',
    'TEXT_SEARCH_MCP_ALLOWED_ROOTS',
    'TEXT_SEARCH_MCP_ROOTS',
    'RG_MCP_CONFIG',
    'RG_MCP_ALLOWED_ROOTS',
    'RG_MCP_ROOTS',
    'TEXT_SEARCH_MCP_MAX_RESULTS',
    'TEXT_SEARCH_MCP_MAX_FILE_SIZE',
    'TEXT_SEARCH_MCP_MAX_FILE_BYTES',
    'TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH',
    'TEXT_SEARCH_MCP_MAX_SNIPPET',
    'TEXT_SEARCH_MCP_BACKEND',
    'TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS',
    'TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES',
    'RG_MCP_MAX_RESULTS',
    'RG_MCP_MAX_FILE_SIZE',
    'RG_MCP_MAX_FILE_BYTES',
    'RG_MCP_MAX_SNIPPET_LENGTH',
    'RG_MCP_MAX_SNIPPET',
    'RG_MCP_BACKEND',
    'RG_MCP_PROCESS_TIMEOUT_MS',
    'RG_MCP_MAX_OUTPUT_BYTES',
  ]) {
    delete process.env[k];
  }
  /* eslint-enable @typescript-eslint/no-dynamic-delete */
}

describe('parseAllowedRootsList', () => {
  it('returns undefined for empty input', () => {
    expect(parseAllowedRootsList(undefined)).toBeUndefined();
    expect(parseAllowedRootsList('')).toBeUndefined();
  });

  it('splits on comma and semicolon', () => {
    expect(parseAllowedRootsList('/a,/b')).toEqual(['/a', '/b']);
    expect(parseAllowedRootsList('/a;/b')).toEqual(['/a', '/b']);
  });

  it('treats a single path as one entry', () => {
    expect(parseAllowedRootsList('/only')).toEqual(['/only']);
  });
});

describe('loadConfig', () => {
  let snapshot: NodeJS.ProcessEnv;

  beforeEach(() => {
    snapshot = { ...process.env };
    clearSearchMcpEnv();
  });

  afterEach(() => {
    process.env = { ...snapshot };
  });

  it('reads allowed roots from TEXT_SEARCH_MCP_ALLOWED_ROOTS', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-roots-a-'));
    const b = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-roots-b-'));
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = `${a},${b}`;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(a), await realpath(b)]);
  });

  it('falls back to TEXT_SEARCH_MCP_ROOTS when ALLOWED_ROOTS unset', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-legacy-'));
    process.env.TEXT_SEARCH_MCP_ROOTS = a;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(a)]);
  });

  it('still accepts legacy RG_MCP_ALLOWED_ROOTS when new vars unset', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rglegacy-'));
    process.env.RG_MCP_ALLOWED_ROOTS = a;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(a)]);
  });

  it('prefers TEXT_SEARCH_MCP_ALLOWED_ROOTS over RG_MCP_ALLOWED_ROOTS when both set', async () => {
    const primary = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-primary-'));
    const secondary = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-secondary-'));
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = primary;
    process.env.RG_MCP_ALLOWED_ROOTS = secondary;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(primary)]);
  });

  it('prefers TEXT_SEARCH_MCP_MAX_FILE_SIZE and TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-envsz-'));
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = root;
    process.env.TEXT_SEARCH_MCP_MAX_FILE_SIZE = '2048';
    process.env.TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH = '120';
    const c = await loadConfig();
    expect(c.maxFileBytes).toBe(2048);
    expect(c.maxSnippetLength).toBe(120);
  });

  it('prefers TEXT_SEARCH_MCP_MAX_RESULTS over RG_MCP_MAX_RESULTS when both set', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-maxr-'));
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = root;
    process.env.TEXT_SEARCH_MCP_MAX_RESULTS = '42';
    process.env.RG_MCP_MAX_RESULTS = '99';
    const c = await loadConfig();
    expect(c.maxResults).toBe(42);
  });

  it('loads JSON allowedRoots and maxFileSize via TEXT_SEARCH_MCP_CONFIG', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cfg-'));
    const repo = path.join(dir, 'repo');
    await mkdir(repo, { recursive: true });
    const cfgPath = path.join(dir, 'cfg.json');
    await writeFile(
      cfgPath,
      JSON.stringify({
        allowedRoots: [repo],
        maxResults: 50,
        maxFileSize: 999999,
        backend: 'auto',
      }),
      'utf8',
    );
    process.env.TEXT_SEARCH_MCP_CONFIG = cfgPath;
    const c = await loadConfig();
    expect(c.maxResults).toBe(50);
    expect(c.maxFileBytes).toBe(999999);
    expect(c.roots).toEqual([await realpath(repo)]);
    await rm(dir, { recursive: true, force: true });
  });

  it('loads JSON file and merges env overrides', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-cfg2-'));
    const repo = path.join(dir, 'repo');
    await mkdir(repo, { recursive: true });
    const cfgPath = path.join(dir, 'cfg.json');
    await writeFile(
      cfgPath,
      JSON.stringify({
        roots: [repo],
        maxResults: 50,
        backend: 'auto',
      }),
      'utf8',
    );
    process.env.TEXT_SEARCH_MCP_CONFIG = cfgPath;
    process.env.TEXT_SEARCH_MCP_MAX_RESULTS = '99';
    const c = await loadConfig();
    expect(c.maxResults).toBe(99);
    expect(c.roots).toEqual([await realpath(repo)]);
    await rm(dir, { recursive: true, force: true });
  });

  it('still reads RG_MCP_CONFIG when TEXT_SEARCH_MCP_CONFIG unset', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rgcfg-'));
    const repo = path.join(dir, 'repo');
    await mkdir(repo, { recursive: true });
    const cfgPath = path.join(dir, 'cfg.json');
    await writeFile(cfgPath, JSON.stringify({ allowedRoots: [repo], backend: 'auto' }), 'utf8');
    process.env.RG_MCP_CONFIG = cfgPath;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(repo)]);
    await rm(dir, { recursive: true, force: true });
  });

  it('fails when roots are missing', async () => {
    await expect(loadConfig()).rejects.toThrow(ConfigError);
    await expect(loadConfig()).rejects.toThrow(/allowed roots/i);
  });

  it('fails when root path does not exist', async () => {
    process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS = path.join(
      os.tmpdir(),
      'nonexistent-text-search-mcp-root-xyz',
    );
    await expect(loadConfig()).rejects.toThrow(/reachable|missing/i);
  });
});
