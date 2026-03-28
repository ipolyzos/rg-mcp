#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as process from 'node:process';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './lib/config.js';
import { logError, logInfo } from './lib/log.js';
import { createMcpServer } from './server.js';

function readVersion(): string {
  const pkgPath = fileURLToPath(new URL('../package.json', import.meta.url));
  const raw = readFileSync(pkgPath, 'utf8');
  const parsed = JSON.parse(raw) as unknown;
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('version' in parsed) ||
    typeof (parsed as { version: unknown }).version !== 'string'
  ) {
    return '0.0.0';
  }
  return (parsed as { version: string }).version;
}

async function main(): Promise<void> {
  const version = readVersion();
  const config = await loadConfig();
  logInfo('starting', {
    version,
    roots: config.roots.length,
    backendPreference: config.backend,
  });
  const server = await createMcpServer(config, version);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

await main().catch((err: unknown) => {
  logError('fatal', err);
  process.exit(1);
});
