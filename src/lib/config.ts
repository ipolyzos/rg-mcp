import { readFile, realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import type { TextSearchMcpConfig, SearchBackendPreference } from '../types.js';

export class ConfigError extends Error {
  declare readonly name: 'ConfigError';
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const fileSchema = z
  .object({
    roots: z.array(z.string().min(1)).optional(),
    allowedRoots: z.array(z.string().min(1)).optional(),
    maxResults: z.number().int().positive().max(500_000).optional(),
    maxFileBytes: z.number().int().positive().max(512 * 1024 * 1024).optional(),
    maxFileSize: z.number().int().positive().max(512 * 1024 * 1024).optional(),
    maxSnippetLength: z.number().int().positive().max(32_000).optional(),
    backend: z.enum(['rg', 'grep', 'auto']).optional(),
    processTimeoutMs: z.number().int().positive().max(900_000).optional(),
    maxOutputBytes: z.number().int().positive().max(256 * 1024 * 1024).optional(),
  })
  .superRefine((data, ctx) => {
    const roots = data.roots ?? data.allowedRoots;
    if (roots === undefined || roots.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'JSON must include a non-empty roots or allowedRoots array',
      });
    }
  });

const defaults = {
  maxResults: 200,
  maxFileBytes: 1024 * 1024,
  maxSnippetLength: 400,
  backend: 'auto' satisfies SearchBackendPreference,
  processTimeoutMs: 120_000,
  maxOutputBytes: 8 * 1024 * 1024,
} as const;

/**
 * Parse a comma- or semicolon-separated allowlist (single path if no delimiter).
 * Pure: safe to unit test without touching `process.env`.
 */
export function parseAllowedRootsList(raw: string | undefined): string[] | undefined {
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

/** First defined integer from env keys, left to right. */
function parseIntEnvFirst(keys: readonly string[]): number | undefined {
  for (const k of keys) {
    const v = parseIntEnv(k);
    if (v !== undefined) return v;
  }
  return undefined;
}

/** First non-empty env value from keys, left to right. */
function firstNonEmptyEnv(keys: readonly string[]): string | undefined {
  for (const k of keys) {
    const v = process.env[k];
    if (v !== undefined && v !== '') return v;
  }
  return undefined;
}

/**
 * Resolve each configured root to a real directory path, ensure it exists,
 * dedupe after canonicalization, and reject non-directory paths.
 * Call at startup so every later path check shares a stable allowlist.
 */
export async function normalizeAllowedRoots(paths: readonly string[]): Promise<string[]> {
  if (paths.length === 0) {
    throw new ConfigError('At least one allowed root path is required');
  }
  const resolved = paths.map((p) => path.resolve(p.trim())).filter((p) => p.length > 0);
  const canonical: string[] = [];
  const seen = new Set<string>();
  for (const p of resolved) {
    let st;
    try {
      st = await stat(p);
    } catch {
      throw new ConfigError(
        `Allowed root is missing or not reachable (check path or permissions): ${p}`,
      );
    }
    if (!st.isDirectory()) {
      throw new ConfigError(`Allowed root must be a directory, not a file: ${p}`);
    }
    const canon = await realpath(p);
    if (!seen.has(canon)) {
      seen.add(canon);
      canonical.push(canon);
    }
  }
  return canonical;
}

async function readConfigFile(filePath: string): Promise<Partial<TextSearchMcpConfig>> {
  let rawText: string;
  try {
    rawText = await readFile(filePath, 'utf8');
  } catch (e) {
    throw new ConfigError(
      `Cannot read TEXT_SEARCH_MCP_CONFIG (or legacy RG_MCP_CONFIG) file ${filePath}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    throw new ConfigError(`Config file must contain valid JSON: ${filePath}`);
  }
  const f = fileSchema.safeParse(parsed);
  if (!f.success) {
    throw new ConfigError(
      `Invalid config file ${filePath}: ${f.error.issues.map((i) => i.message).join('; ')}`,
    );
  }
  const rootList = f.data.roots ?? f.data.allowedRoots;
  if (rootList === undefined || rootList.length === 0) {
    throw new ConfigError(`Invalid config file ${filePath}: missing roots or allowedRoots`);
  }
  const maxFile =
    f.data.maxFileBytes ?? f.data.maxFileSize ?? undefined;
  const partial: Partial<TextSearchMcpConfig> = {
    roots: rootList.map((r) => path.resolve(r)),
  };
  if (f.data.maxResults !== undefined) partial.maxResults = f.data.maxResults;
  if (maxFile !== undefined) partial.maxFileBytes = maxFile;
  if (f.data.maxSnippetLength !== undefined) partial.maxSnippetLength = f.data.maxSnippetLength;
  if (f.data.backend !== undefined) partial.backend = f.data.backend;
  if (f.data.processTimeoutMs !== undefined) partial.processTimeoutMs = f.data.processTimeoutMs;
  if (f.data.maxOutputBytes !== undefined) partial.maxOutputBytes = f.data.maxOutputBytes;
  return partial;
}

export async function loadConfig(): Promise<TextSearchMcpConfig> {
  const filePath = firstNonEmptyEnv(['TEXT_SEARCH_MCP_CONFIG', 'RG_MCP_CONFIG']);
  const fromFile =
    filePath === undefined
      ? ({} satisfies Partial<TextSearchMcpConfig>)
      : await readConfigFile(path.resolve(filePath));

  const envList =
    parseAllowedRootsList(process.env.TEXT_SEARCH_MCP_ALLOWED_ROOTS) ??
    parseAllowedRootsList(process.env.RG_MCP_ALLOWED_ROOTS) ??
    parseAllowedRootsList(process.env.TEXT_SEARCH_MCP_ROOTS) ??
    parseAllowedRootsList(process.env.RG_MCP_ROOTS);
  const rawRoots =
    envList !== undefined ? envList.map((r) => path.resolve(r)) : fromFile.roots;

  if (rawRoots === undefined || rawRoots.length === 0) {
    throw new ConfigError(
      'No allowed roots configured. Set TEXT_SEARCH_MCP_ALLOWED_ROOTS (or TEXT_SEARCH_MCP_ROOTS), legacy RG_MCP_ALLOWED_ROOTS / RG_MCP_ROOTS, or TEXT_SEARCH_MCP_CONFIG / RG_MCP_CONFIG with roots/allowedRoots.',
    );
  }

  const roots = await normalizeAllowedRoots(rawRoots);

  const maxResults =
    parseIntEnvFirst(['TEXT_SEARCH_MCP_MAX_RESULTS', 'RG_MCP_MAX_RESULTS']) ??
    fromFile.maxResults ??
    defaults.maxResults;
  const maxFileBytes =
    parseIntEnvFirst([
      'TEXT_SEARCH_MCP_MAX_FILE_SIZE',
      'TEXT_SEARCH_MCP_MAX_FILE_BYTES',
      'RG_MCP_MAX_FILE_SIZE',
      'RG_MCP_MAX_FILE_BYTES',
    ]) ??
    fromFile.maxFileBytes ??
    defaults.maxFileBytes;
  const maxSnippetLength =
    parseIntEnvFirst([
      'TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH',
      'TEXT_SEARCH_MCP_MAX_SNIPPET',
      'RG_MCP_MAX_SNIPPET_LENGTH',
      'RG_MCP_MAX_SNIPPET',
    ]) ??
    fromFile.maxSnippetLength ??
    defaults.maxSnippetLength;
  const processTimeoutMs =
    parseIntEnvFirst(['TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS', 'RG_MCP_PROCESS_TIMEOUT_MS']) ??
    fromFile.processTimeoutMs ??
    defaults.processTimeoutMs;
  const maxOutputBytes =
    parseIntEnvFirst(['TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES', 'RG_MCP_MAX_OUTPUT_BYTES']) ??
    fromFile.maxOutputBytes ??
    defaults.maxOutputBytes;

  const envBackend = firstNonEmptyEnv(['TEXT_SEARCH_MCP_BACKEND', 'RG_MCP_BACKEND']);
  const backendParsed = z.enum(['rg', 'grep', 'auto']).safeParse(envBackend);
  if (envBackend !== undefined && !backendParsed.success) {
    throw new ConfigError(
      'TEXT_SEARCH_MCP_BACKEND must be one of: rg, grep, auto (legacy RG_MCP_BACKEND is also accepted)',
    );
  }
  const backend = backendParsed.success
    ? backendParsed.data
    : (fromFile.backend ?? defaults.backend);

  const merged: TextSearchMcpConfig = {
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
