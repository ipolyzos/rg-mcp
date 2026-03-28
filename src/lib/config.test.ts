import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, realpath, writeFile, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { loadConfig, parseAllowedRootsList, ConfigError } from './config.js';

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
  });

  afterEach(() => {
    process.env = { ...snapshot };
  });

  it('reads allowed roots from RG_MCP_ALLOWED_ROOTS', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-roots-a-'));
    const b = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-roots-b-'));
    delete process.env.RG_MCP_CONFIG;
    delete process.env.RG_MCP_ROOTS;
    process.env.RG_MCP_ALLOWED_ROOTS = `${a},${b}`;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(a), await realpath(b)]);
  });

  it('falls back to RG_MCP_ROOTS when ALLOWED_ROOTS unset', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-legacy-'));
    delete process.env.RG_MCP_CONFIG;
    delete process.env.RG_MCP_ALLOWED_ROOTS;
    process.env.RG_MCP_ROOTS = a;
    const c = await loadConfig();
    expect(c.roots).toEqual([await realpath(a)]);
  });

  it('prefers RG_MCP_MAX_FILE_SIZE and RG_MCP_MAX_SNIPPET_LENGTH', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-envsz-'));
    delete process.env.RG_MCP_CONFIG;
    process.env.RG_MCP_ALLOWED_ROOTS = root;
    process.env.RG_MCP_MAX_FILE_SIZE = '2048';
    process.env.RG_MCP_MAX_SNIPPET_LENGTH = '120';
    delete process.env.RG_MCP_ROOTS;
    const c = await loadConfig();
    expect(c.maxFileBytes).toBe(2048);
    expect(c.maxSnippetLength).toBe(120);
  });

  it('loads JSON allowedRoots and maxFileSize', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-cfg-'));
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
    process.env.RG_MCP_CONFIG = cfgPath;
    delete process.env.RG_MCP_ALLOWED_ROOTS;
    delete process.env.RG_MCP_ROOTS;
    const c = await loadConfig();
    expect(c.maxResults).toBe(50);
    expect(c.maxFileBytes).toBe(999999);
    expect(c.roots).toEqual([await realpath(repo)]);
    await rm(dir, { recursive: true, force: true });
  });

  it('loads JSON file and merges env overrides', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-cfg2-'));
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
    process.env.RG_MCP_CONFIG = cfgPath;
    process.env.RG_MCP_MAX_RESULTS = '99';
    delete process.env.RG_MCP_ALLOWED_ROOTS;
    delete process.env.RG_MCP_ROOTS;
    const c = await loadConfig();
    expect(c.maxResults).toBe(99);
    expect(c.roots).toEqual([await realpath(repo)]);
    await rm(dir, { recursive: true, force: true });
  });

  it('fails when roots are missing', async () => {
    delete process.env.RG_MCP_CONFIG;
    delete process.env.RG_MCP_ROOTS;
    delete process.env.RG_MCP_ALLOWED_ROOTS;
    await expect(loadConfig()).rejects.toThrow(ConfigError);
    await expect(loadConfig()).rejects.toThrow(/allowed roots/i);
  });

  it('fails when root path does not exist', async () => {
    delete process.env.RG_MCP_CONFIG;
    delete process.env.RG_MCP_ROOTS;
    process.env.RG_MCP_ALLOWED_ROOTS = path.join(os.tmpdir(), 'nonexistent-rg-mcp-root-xyz');
    await expect(loadConfig()).rejects.toThrow(/reachable|missing/i);
  });
});
