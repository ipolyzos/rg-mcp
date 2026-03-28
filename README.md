# rg-mcp

stdio [Model Context Protocol](https://modelcontextprotocol.io) server for **read-only** text search using [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`), with optional **grep** fallback when `rg` is missing.

- MCP traffic uses **stdout** only; logging uses **stderr**.
- Search is limited to configured **root paths**; subprocesses use **`spawn` with argument arrays** (no shell).
- `src/lib/process.ts` exposes `runProcess`, `runRipgrepJson`, `runGrepSearch`, and analyzers that treat **ripgrep exit `1` as “no matches”**, not a process failure.

Design reference: [docs/architecture.md](docs/architecture.md).

## Requirements

- Node.js **20.11+**
- `rg` recommended on `PATH`; GNU-style `grep` for fallback

## Configuration

At least one **existing directory** root is required. Values are normalized with `realpath` at startup; duplicates collapse.

| Variable | Purpose |
|----------|---------|
| `RG_MCP_CONFIG` | Path to JSON config file |
| `RG_MCP_ALLOWED_ROOTS` | Comma- or `;`-separated directory list (preferred) |
| `RG_MCP_ROOTS` | Legacy alias when `RG_MCP_ALLOWED_ROOTS` is unset |
| `RG_MCP_MAX_RESULTS` | Cap on returned matches (default `200`) |
| `RG_MCP_MAX_FILE_SIZE` | Per-file byte limit → ripgrep `--max-filesize` (default 1 MiB) |
| `RG_MCP_MAX_FILE_BYTES` | Legacy alias for `RG_MCP_MAX_FILE_SIZE` |
| `RG_MCP_MAX_SNIPPET_LENGTH` | Max characters per match line (default `400`) |
| `RG_MCP_MAX_SNIPPET` | Legacy alias for `RG_MCP_MAX_SNIPPET_LENGTH` |
| `RG_MCP_BACKEND` | `rg`, `grep`, or `auto` (default `auto`; `auto` prefers `rg`) |
| `RG_MCP_PROCESS_TIMEOUT_MS` | Subprocess timeout (default `120000`) |
| `RG_MCP_MAX_OUTPUT_BYTES` | Max captured stdout (default 8 MiB) |

Example `config.json`:

```json
{
  "allowedRoots": ["/path/to/repo"],
  "maxResults": 100,
  "maxFileSize": 1048576,
  "maxSnippetLength": 300,
  "backend": "auto"
}
```

(`roots` / `maxFileBytes` remain supported aliases in the file.)

Environment variables override file values when set.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Compile to `dist/` |
| `npm run dev` | Run from TypeScript (`tsx`, stdio) |
| `npm start` | Run `dist/index.js` |
| `npm run lint` | ESLint |
| `npm test` | Vitest |

## Local run

```bash
npm install
npm run build
export RG_MCP_ALLOWED_ROOTS="$PWD"
npm start
```

Entry binary: `rg-mcp` (from `package.json` `"bin"` after install / `npm link`).

## MCP tools (read-only)

Structured JSON via `structuredContent`. Logging stays on **stderr** only.

| Tool | Role |
|------|------|
| `search_text` | Literal / fixed-string search (`rg -F`; `grep -F` fallback). Optional: `root`, `path`, `includeGlob` / `excludeGlob`, `caseSensitive` (default true), `includeHidden`, `maxResults` (capped by `RG_MCP_MAX_RESULTS`) |
| `search_regex` | Regex via ripgrep `--engine default` + `--json` (not PCRE2). Optional: `root`, `path`, globs, `caseSensitive`, `includeHidden`, `maxResults`, `multiline` (`-U`, `--multiline-dotall`). Requires `rg` |
| `count_matches` | Totals + `filesWithMatches`; optional `groupByFile` (default true). `queryMode` `text`|`regex`; ripgrep `--count-matches` / `--stats --quiet` for totals-only |
| `search_in_files` | Literal search with `fileIncludeGlobs` and optional `pathFilter` |

`search_text`, `search_regex`, and `count_matches` are implemented; remaining tools are **stubs** until wired. Inputs are validated (relative paths; globs cannot be absolute or contain `..`).

Each **`structuredContent`** payload is **schema v1**: `tool`, `schemaVersion`, `backend` (`rg` \| `grep`), `queryMode`, `rootsSearched`, include/exclude patterns, `totalMatchCount`, `truncated`, `truncationReason`, `warnings`, `completedSuccessfully`, and tool-specific fields (`matches`, `perFile`, `byFile`, …). See [docs/architecture.md](docs/architecture.md).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
