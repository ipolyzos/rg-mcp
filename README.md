# rg-mcp

stdio [Model Context Protocol](https://modelcontextprotocol.io) server for **read-only** text search using [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`), with optional **grep** fallback when `rg` is missing.

- MCP traffic uses **stdout** only; logging uses **stderr**.
- Search is limited to configured **root paths**; subprocesses use **`spawn` with argument arrays** (no shell).

Design reference: [docs/architecture.md](docs/architecture.md) (target tool surface: `search_text`, `search_regex`, `count_matches`, `search_in_files`).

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

## MCP tool

**`code_search`** (read-only)

- `pattern` (string, required)
- `path` (string, optional) — relative path under a configured root
- `includeGlob` (string[], optional)
- `caseSensitive` (boolean, optional)
- `fixedStrings` (boolean, optional) — literal pattern (`-F`)

Structured result: `backend` (`rg`|`grep`), `matches`, `truncated`, optional `truncateReason` and `diagnostics`.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
