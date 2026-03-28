/** Prefer `rg`, or `auto` to use ripgrep when present and grep otherwise. */
export type SearchBackendPreference = 'rg' | 'grep' | 'auto';

export type ResolvedSearchBackend = 'rg' | 'grep';

export interface RgMcpConfig {
  roots: string[];
  maxResults: number;
  maxFileBytes: number;
  maxSnippetLength: number;
  backend: SearchBackendPreference;
  processTimeoutMs: number;
  maxOutputBytes: number;
}

export interface SearchMatch {
  path: string;
  line: number;
  text: string;
}
