import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import type { RgMcpConfig, SearchBackendPreference } from '../types.js';

export class ConfigError extends Error {
  declare readonly name: 'ConfigError';
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const fileSchema = z.object({
  roots: z.array(z.string().min(1)).min(1),
  maxResults: z.number().int().positive().max(500_000).optional(),
  maxFileBytes: z.number().int().positive().max(512 * 1024 * 1024).optional(),
  maxSnippetLength: z.number().int().positive().max(32_000).optional(),
  backend: z.enum(['rg', 'grep', 'auto']).optional(),
  processTimeoutMs: z.number().int().positive().max(900_000).optional(),
  maxOutputBytes: z.number().int().positive().max(256 * 1024 * 1024).optional(),
});

const defaults = {
  maxResults: 200,
  maxFileBytes: 1024 * 1024,
  maxSnippetLength: 400,
  backend: 'auto' satisfies SearchBackendPreference,
  processTimeoutMs: 120_000,
  maxOutputBytes: 8 * 1024 * 1024,
} as const;

function parseRoots(raw: string | undefined): string[] | undefined {
  if (raw === undefined || raw === '') return undefined;
  const parts = raw.includes(';')
    ? raw.split(';')
    : raw.includes(',')
      ? raw.split(',')
      : [raw];
  const roots = parts.map((p) => p.trim()).filter(Boolean);
  return roots.length ? roots : undefined;
}

function parseIntEnv(key: string): number | undefined {
  const v = process.env[key];
  if (v === undefined || v === '') return undefined;
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) throw new ConfigError(`${key} must be an integer`);
  return n;
}

async function readConfigFile(filePath: string): Promise<Partial<RgMcpConfig>> {
  let rawText: string;
  try {
    rawText = await readFile(filePath, 'utf8');
  } catch (e) {
    throw new ConfigError(
      `Cannot read RG_MCP_CONFIG file ${filePath}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    throw new ConfigError(`RG_MCP_CONFIG must contain valid JSON: ${filePath}`);
  }
  const f = fileSchema.safeParse(parsed);
  if (!f.success) {
    throw new ConfigError(
      `Invalid config file ${filePath}: ${f.error.issues.map((i) => i.message).join('; ')}`,
    );
  }
  const partial: Partial<RgMcpConfig> = {
    roots: f.data.roots.map((r) => path.resolve(r)),
  };
  if (f.data.maxResults !== undefined) partial.maxResults = f.data.maxResults;
  if (f.data.maxFileBytes !== undefined) partial.maxFileBytes = f.data.maxFileBytes;
  if (f.data.maxSnippetLength !== undefined) partial.maxSnippetLength = f.data.maxSnippetLength;
  if (f.data.backend !== undefined) partial.backend = f.data.backend;
  if (f.data.processTimeoutMs !== undefined) partial.processTimeoutMs = f.data.processTimeoutMs;
  if (f.data.maxOutputBytes !== undefined) partial.maxOutputBytes = f.data.maxOutputBytes;
  return partial;
}

export async function loadConfig(): Promise<RgMcpConfig> {
  const filePath = process.env.RG_MCP_CONFIG;
  const fromFile =
    filePath === undefined || filePath === ''
      ? ({} satisfies Partial<RgMcpConfig>)
      : await readConfigFile(path.resolve(filePath));

  const envRoots = parseRoots(process.env.RG_MCP_ROOTS);
  const roots = envRoots?.map((r) => path.resolve(r)) ?? fromFile.roots;

  if (roots === undefined || roots.length === 0) {
    throw new ConfigError(
      'Configure allowed roots with RG_MCP_CONFIG (roots array) or RG_MCP_ROOTS (comma- or semicolon-separated paths)',
    );
  }

  const maxResults = parseIntEnv('RG_MCP_MAX_RESULTS') ?? fromFile.maxResults ?? defaults.maxResults;
  const maxFileBytes =
    parseIntEnv('RG_MCP_MAX_FILE_BYTES') ?? fromFile.maxFileBytes ?? defaults.maxFileBytes;
  const maxSnippetLength =
    parseIntEnv('RG_MCP_MAX_SNIPPET') ?? fromFile.maxSnippetLength ?? defaults.maxSnippetLength;
  const processTimeoutMs =
    parseIntEnv('RG_MCP_PROCESS_TIMEOUT_MS') ??
    fromFile.processTimeoutMs ??
    defaults.processTimeoutMs;
  const maxOutputBytes =
    parseIntEnv('RG_MCP_MAX_OUTPUT_BYTES') ?? fromFile.maxOutputBytes ?? defaults.maxOutputBytes;

  const envBackend = process.env.RG_MCP_BACKEND;
  const backendParsed = z.enum(['rg', 'grep', 'auto']).safeParse(envBackend);
  if (envBackend !== undefined && envBackend !== '' && !backendParsed.success) {
    throw new ConfigError('RG_MCP_BACKEND must be one of: rg, grep, auto');
  }
  const backend = backendParsed.success
    ? backendParsed.data
    : (fromFile.backend ?? defaults.backend);

  const merged: RgMcpConfig = {
    roots,
    maxResults,
    maxFileBytes,
    maxSnippetLength,
    backend,
    processTimeoutMs,
    maxOutputBytes,
  };

  const fullSchema = z.object({
    roots: z.array(z.string().min(1)).min(1),
    maxResults: z.number().int().positive().max(500_000),
    maxFileBytes: z.number().int().positive().max(512 * 1024 * 1024),
    maxSnippetLength: z.number().int().positive().max(32_000),
    backend: z.enum(['rg', 'grep', 'auto']),
    processTimeoutMs: z.number().int().positive().max(900_000),
    maxOutputBytes: z.number().int().positive().max(256 * 1024 * 1024),
  });
  const check = fullSchema.safeParse(merged);
  if (!check.success) {
    throw new ConfigError(
      `Invalid configuration: ${check.error.issues.map((i) => i.message).join('; ')}`,
    );
  }
  return merged;
}
