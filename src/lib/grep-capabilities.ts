/**
 * Probe `grep --version` to confirm **GNU grep** before using the grep code path.
 * BusyBox / BSD implementations may lack GNU flags (`--include`, recursive `-R`, etc.).
 */

import { ConfigError } from './config.js';
import { runProcess } from './process.js';
import type { GrepBackendCapabilities, ResolvedSearchBackend } from '../types.js';

/** Parse combined stdout/stderr from `grep --version`. Exported for unit tests. */
export function inferGrepCapabilitiesFromVersionOutput(
  stdout: string,
  stderr: string,
): GrepBackendCapabilities {
  const text = `${stdout}\n${stderr}`.trim();
  if (!text) return { isGnuGrep: false };
  const firstLine = text.split('\n')[0]?.trim();
  const isGnu = /\bGNU grep\b/i.test(text);
  return {
    isGnuGrep: isGnu,
    ...(firstLine !== undefined && firstLine !== '' ? { versionLine: firstLine } : {}),
  };
}

export async function detectGrepCapabilities(): Promise<GrepBackendCapabilities> {
  const raw = await runProcess({
    command: 'grep',
    args: ['--version'],
    timeoutMs: 5000,
    maxStdoutBytes: 8192,
    maxStderrBytes: 8192,
  });
  if (raw.spawnError !== undefined && raw.spawnError !== '') {
    return { isGnuGrep: false };
  }
  return inferGrepCapabilitiesFromVersionOutput(raw.stdout, raw.stderr);
}

/**
 * When the resolved backend is `grep`, require GNU grep so recursive + glob flags behave as documented.
 */
export async function assertGnuGrepWhenUsingGrepBackend(
  backend: ResolvedSearchBackend,
): Promise<GrepBackendCapabilities | undefined> {
  if (backend !== 'grep') return undefined;
  const caps = await detectGrepCapabilities();
  if (!caps.isGnuGrep) {
    throw new ConfigError(
      'GNU grep is required when TEXT_SEARCH_MCP_BACKEND resolves to grep (ripgrep unavailable; legacy RG_MCP_BACKEND). The grep on PATH does not report as GNU grep. Install GNU grep (e.g. the `grep` package on Linux, or `brew install grep` and ensure it is first on PATH), or install ripgrep and use TEXT_SEARCH_MCP_BACKEND=auto or rg.',
    );
  }
  return caps;
}
