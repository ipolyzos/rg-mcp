# rg-mcp

stdio [Model Context Protocol](https://modelcontextprotocol.io) server for **read-only** text search using [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`), with optional **grep** fallback when `rg` is missing.

- MCP traffic uses **stdout** only; logging uses **stderr**.
- Search is limited to configured **root paths**; subprocesses use **`spawn` with argument arrays** (no shell).

Design reference: [docs/architecture.md](docs/architecture.md).

## Requirements

- Node.js **20.11+**
- `rg` recommended on `PATH`; GNU-style `grep` for fallback

## Configuration

At least one root is required: **`RG_MCP_ROOTS`** and/or **`RG_MCP_CONFIG`** (JSON with a `roots` array).

| Variable | Purpose |
|----------|---------|
| `RG_MCP_CONFIG` | Path to JSON config |
| `RG_MCP_ROOTS` | Comma- or `;`-separated directory list |
| `RG_MCP_MAX_RESULTS` | Cap on returned matches (default `200`) |
| `RG_MCP_MAX_FILE_BYTES` | Ripgrep `--max-filesize` budget (default 1 MiB) |
| `RG_MCP_MAX_SNIPPET` | Max characters per match line (default `400`) |
| `RG_MCP_BACKEND` | `rg`, `grep`, or `auto` (default `auto`; `auto` prefers `rg`) |
| `RG_MCP_PROCESS_TIMEOUT_MS` | Subprocess timeout (default `120000`) |
| `RG_MCP_MAX_OUTPUT_BYTES` | Max captured stdout (default 8 MiB) |

Example `config.json`:

```json
{
  "roots": ["/path/to/repo"],
  "maxResults": 100,
  "maxFileBytes": 1048576,
  "maxSnippetLength": 300,
  "backend": "auto"
}
```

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
export RG_MCP_ROOTS="$PWD"
npm start
```

Entry binary: `rg-mcp` (from `package.json` `"bin"` after install / `npm link`).

## MCP tools (read-only)

Structured JSON via `structuredContent`. Logging stays on **stderr** only.

| Tool | Role |
|------|------|
| `search_text` | Literal / fixed-string search |
| `search_regex` | Regex search |
| `count_matches` | Totals; optional `groupByFile` (default true) |
| `search_in_files` | Literal search with `fileIncludeGlobs` and optional `pathFilter` |

Handlers are **stubs** (empty `matches`, zero counts) until ripgrep wiring lands; inputs are validated (relative paths; globs cannot be absolute or contain `..`).

Each result includes `kind`, `backend` (`ripgrep` \| `grep`), `truncated`, `warnings`, and tool-specific fields per [docs/architecture.md](docs/architecture.md).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
