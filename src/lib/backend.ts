import { ConfigError } from './config.js';
import { commandAvailable } from './process.js';
import type { RgMcpConfig, ResolvedSearchBackend } from '../types.js';

export async function resolveSearchBackend(
  preference: RgMcpConfig['backend'],
): Promise<ResolvedSearchBackend> {
  if (preference === 'rg') {
    if (!(await commandAvailable('rg'))) {
      throw new ConfigError('backend is rg but ripgrep (rg) is not on PATH');
    }
    return 'rg';
  }
  if (preference === 'grep') {
    if (!(await commandAvailable('grep'))) {
      throw new ConfigError('backend is grep but grep is not on PATH');
    }
    return 'grep';
  }
  if (await commandAvailable('rg')) return 'rg';
  if (await commandAvailable('grep')) return 'grep';
  throw new ConfigError('auto backend needs ripgrep (rg) or grep on PATH');
}

export function toPublicBackend(backend: ResolvedSearchBackend): 'ripgrep' | 'grep' {
  return backend === 'rg' ? 'ripgrep' : 'grep';
}
