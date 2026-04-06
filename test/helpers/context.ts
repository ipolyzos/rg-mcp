import type {
  GrepBackendCapabilities,
  TextSearchMcpConfig,
  ResolvedSearchBackend,
  ToolContext,
} from '../../src/types.js';

export function makeTestConfig(roots: string[], overrides?: Partial<TextSearchMcpConfig>): TextSearchMcpConfig {
  return {
    roots,
    maxResults: overrides?.maxResults ?? 200,
    maxFileBytes: overrides?.maxFileBytes ?? 1024 * 1024,
    maxSnippetLength: overrides?.maxSnippetLength ?? 200,
    backend: overrides?.backend ?? 'auto',
    processTimeoutMs: overrides?.processTimeoutMs ?? 30_000,
    maxOutputBytes: overrides?.maxOutputBytes ?? 4 * 1024 * 1024,
  };
}

export function makeToolContext(
  root: string,
  backend: ResolvedSearchBackend,
  configOverrides?: Partial<TextSearchMcpConfig>,
  grepCapabilities?: GrepBackendCapabilities,
): ToolContext {
  return {
    config: makeTestConfig([root], configOverrides),
    backend,
    ...(grepCapabilities !== undefined ? { grepCapabilities } : {}),
  };
}
