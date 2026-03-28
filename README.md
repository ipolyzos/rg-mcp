# rg-mcp

**Read-only code search over [Model Context Protocol](https://modelcontextprotocol.io) (stdio)** — backed by [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) with an optional **GNU grep** fallback. Hosts (IDEs, agents, scripts) get **validated, schema-versioned JSON** instead of ad-hoc shell pipelines.

Architecture and layering: [docs/architecture.md](docs/architecture.md). Contributor code map: [docs/contributing.md](docs/contributing.md). Release notes: [CHANGELOG.md](CHANGELOG.md).

**Further documentation:** [Client contract](docs/client-contract.md) (schema v1 + errors) · [Security](SECURITY.md) · [Deployment](docs/deployment.md) · [Releasing](docs/releasing.md) · [ADRs](docs/decisions/README.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Generated tool JSON Schema](docs/generated/tool-schemas.json)

## Contents

- [rg-mcp](#rg-mcp)
	- [Contents](#contents)
	- [Further documentation](#further-documentation)
	- [What it does](#what-it-does)
	- [Why it exists](#why-it-exists)
	- [Design principles](#design-principles)
	- [Why read-only first](#why-read-only-first)
	- [Tools](#tools)
	- [Safety model (summary)](#safety-model-summary)
	- [How allowed roots work](#how-allowed-roots-work)
	- [Configuration](#configuration)
	- [Installation](#installation)
	- [Connecting an MCP client (stdio)](#connecting-an-mcp-client-stdio)
	- [Development workflow](#development-workflow)
	- [Local testing](#local-testing)
	- [Troubleshooting](#troubleshooting)
	- [Example MCP tool calls](#example-mcp-tool-calls)
	- [Example outputs](#example-outputs)
	- [Structured JSON vs raw grep output](#structured-json-vs-raw-grep-output)
	- [Limitations](#limitations)
	- [Fallback: ripgrep vs GNU grep](#fallback-ripgrep-vs-gnu-grep)
	- [Roadmap ideas](#roadmap-ideas)
	- [License](#license)

---

## Further documentation

| Document | Purpose |
|----------|---------|
| [docs/client-contract.md](docs/client-contract.md) | **`structuredContent`** fields, **`truncationReason`**, MCP error JSON shapes (`path_error`, `invalid_arguments`, …). |
| [docs/generated/tool-schemas.json](docs/generated/tool-schemas.json) | JSON Schema for all tool inputs/outputs (regenerate: **`npm run docs:schemas`**). |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting, threat model, hardening hints. |
| [docs/deployment.md](docs/deployment.md) | Stdio checklist, **Dockerfile** usage, mounts and env. |
| [docs/releasing.md](docs/releasing.md) | Version bump, CHANGELOG, npm publish, when to bump **`schemaVersion`**. |
| [docs/decisions/](docs/decisions/README.md) | Short ADRs (four tools, Rust regex, GNU grep, global match cap). |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Community standards (Contributor Covenant 2.1). |

---

## What it does

rg-mcp runs as a single Node.js process that speaks MCP on **stdin/stdout**. It exposes four search tools that:

- Restrict all filesystem access to **configured allowlisted roots** (directories you explicitly permit).
- Spawn **only** `rg` or `grep` via `child_process.spawn` with **`shell: false`** and argv arrays (no shell injection surface).
- Return **`structuredContent`** matching Zod **schema v1** (`tool`, `schemaVersion`, `backend`, matches, truncation flags, warnings, etc.).

Logging and diagnostics use **stderr** only so **stdout** stays dedicated to MCP JSON-RPC.

---

## Why it exists

Raw invocations of `grep` / `rg` from LLM-driven workflows tend to fail in the same ways: unbounded output, ambiguous paths, pipe-to-shell mistakes, and outputs that are painful to parse reliably. rg-mcp centralizes **policy** (roots, caps, timeouts) and **parsing** (ripgrep `--json` when available) behind a small, typed tool surface so clients can rely on **deterministic shapes** and **explicit failure modes** instead of scraping text.

---

## Design principles

1. **Read-only by default** — No tool mutates files; the only side effect is spawning search binaries under strict limits.
2. **Explicit allowlists** — Every search path resolves under canonical roots established at startup; relative API paths cannot escape via `..` or absolute prefixes.
3. **No shell** — Arguments are passed as arrays; literals use `--` where ripgrep requires it.
4. **Bounded work** — Timeouts, stdout/stderr byte caps, per-request and global match caps, per-file size limits, and parse line limits prevent runaway jobs.
5. **Honest backends** — When GNU grep cannot implement a feature (`regex`, `includeHidden`, rich JSON), the server **fails structured** or documents behavior in `warnings` rather than silently pretending parity with ripgrep.
6. **Versioned payloads** — `schemaVersion: 1` allows clients to evolve while detecting breaking changes.

---

## Why read-only first

Search is the highest-leverage, lowest-risk primitive for “understand this codebase” workflows. Keeping the server read-only avoids entire classes of accidents (overwrites, destructive refactors) while still enabling navigation, impact analysis, and test discovery. A focused read-only surface is easier to audit, to reason about in production, and to combine with separate edit/deploy tools when you intentionally add mutability later.

---

## Tools

| Tool | Purpose |
|------|---------|
| **`search_text`** | Fixed-string search (`rg -F` / GNU `grep -F`). Optional `root`, `path`, `includeGlob` / `excludeGlob`, `caseSensitive`, `includeHidden` (ripgrep only), `maxResults`. |
| **`search_regex`** | Regex search via ripgrep `--engine default` (Rust regex, **not** PCRE2) and `--json`. Optional `root`, `path`, globs, `caseSensitive`, `includeHidden`, `maxResults`, `multiline`. **Requires `rg`**. |
| **`count_matches`** | Match counts; `queryMode` `text` \| `regex`. Optional `groupByFile` (default `true`). Ripgrep uses `--count-matches` / `--stats`; GNU grep text mode uses a different strategy (see warnings). |
| **`search_in_files`** | Text or regex search scoped by `fileIncludeGlobs`, `extensions`, and/or validated `explicitFiles`, plus optional `pathFilter`, `excludeGlob`, etc. Regex / JSON richness requires `rg`. |

Inputs are validated with Zod (pattern length, glob safety, relative paths). Tool handlers are annotated **`readOnlyHint: true`** for MCP consumers.

---

## Safety model (summary)

| Area | Behavior |
|------|----------|
| **Filesystem** | Only paths under configured roots; API paths are relative; `..`, `/`, `C:\`, and UNC prefixes rejected at validation; containment checked after `realpath`. |
| **Subprocess** | `spawn`, not `exec`; no shell; patterns and paths are separate argv elements. |
| **Transport** | MCP on stdout; logs on stderr. |
| **Size / time** | `RG_MCP_MAX_OUTPUT_BYTES`, `RG_MCP_PROCESS_TIMEOUT_MS`, `RG_MCP_MAX_RESULTS`, `RG_MCP_MAX_FILE_SIZE`, `RG_MCP_MAX_SNIPPET_LENGTH`; ripgrep JSON lines over **2 Mi** characters skipped; GNU grep parse lines over **512k** characters skipped (`warnings` explain partial parses). |
| **Errors** | Typed MCP error payloads: `invalid_arguments` (Zod `details`), `path_error` (`code` + `hint`), `regex_validation`, `execution_failed`. |

**GNU grep caveat:** line-based grep output is parsed as `path:line:text` from the **first** colon. File names containing `:` can mis-parse; prefer ripgrep when possible.

Full detail is consolidated in the **Limitations** section below and in [docs/architecture.md](docs/architecture.md).

---

## How allowed roots work

1. **Startup** — You configure one or more **existing directories** via `RG_MCP_ALLOWED_ROOTS` (or `RG_MCP_CONFIG` / legacy `RG_MCP_ROOTS`). Each entry is normalized with `realpath`, must be a directory, and duplicates collapse.
2. **Scope of search** — By default, tools search **all** configured roots. Optional tool argument **`root`** narrows execution to a **single** root; the value must be the **same canonical path** the server resolved at startup (agents should reuse paths from deployment docs or prior responses’ `rootsSearched`).
3. **Subpaths** — `path`, `pathFilter`, and `explicitFiles` entries are **relative** segments (e.g. `src`, `packages/foo`). They are joined only under an allowed root and must stay inside it after normalization.
4. **No arbitrary filesystem** — There is no API to pass `/etc/passwd` or `../../outside`; invalid combinations yield `path_error` with a stable `code` for clients.

---

## Configuration

Environment variables override values from optional `RG_MCP_CONFIG` JSON when set.

| Variable | Purpose |
|----------|---------|
| `RG_MCP_CONFIG` | Path to JSON config file |
| `RG_MCP_ALLOWED_ROOTS` | Comma- or `;`-separated directory list (**preferred**) |
| `RG_MCP_ROOTS` | Legacy alias when `RG_MCP_ALLOWED_ROOTS` is unset |
| `RG_MCP_MAX_RESULTS` | Max matches returned per call (default `200`) |
| `RG_MCP_MAX_FILE_SIZE` | Bytes → ripgrep `--max-filesize` (default 1 MiB) |
| `RG_MCP_MAX_FILE_BYTES` | Legacy alias for `RG_MCP_MAX_FILE_SIZE` |
| `RG_MCP_MAX_SNIPPET_LENGTH` | Max characters per match line / snippet (default `400`) |
| `RG_MCP_MAX_SNIPPET` | Legacy alias for `RG_MCP_MAX_SNIPPET_LENGTH` |
| `RG_MCP_BACKEND` | `rg`, `grep`, or `auto` (default **`auto`**; prefers `rg`; `grep` requires **GNU grep** at startup) |
| `RG_MCP_PROCESS_TIMEOUT_MS` | Subprocess wall clock (default `120000`) |
| `RG_MCP_MAX_OUTPUT_BYTES` | Max captured stdout per subprocess (default 8 MiB) |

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

---

## Installation

**Requirements:** Node.js **≥ 20.11** · `rg` strongly recommended on `PATH` · if the backend resolves to grep, **GNU grep** must be detected (`grep --version`).

From a checkout or published package:

```bash
npm install
npm run build
```

Global or monorepo usage after build:

```bash
npm link   # optional: makes `rg-mcp` available on PATH
```

The **`rg-mcp`** binary is declared in `package.json` (`bin` → `dist/index.js`). Ensure `RG_MCP_ALLOWED_ROOTS` (or config file) is set before clients connect.

---

## Connecting an MCP client (stdio)

The server speaks MCP over **stdin/stdout**. Configure the host with a **command**, optional **`args`**, and **environment** (at minimum **`RG_MCP_ALLOWED_ROOTS`** for real workspaces).

**Example — local checkout** (use absolute paths on your machine):

```json
{
  "mcpServers": {
    "rg-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/rg-mcp/dist/index.js"],
      "env": {
        "RG_MCP_ALLOWED_ROOTS": "/absolute/path/to/repo"
      }
    }
  }
}
```

- **Cursor:** merge the `rg-mcp` entry into `mcpServers` in Cursor MCP settings (user or project).
- **Other hosts:** same idea — `command` + `args` + `env`; avoid unnecessary shell wrappers so arguments are not re-parsed.

Prefer **`npm run build`** so `dist/index.js` exists. After changing roots or upgrading the server, **restart the MCP session** so the host spawns a new process.

---

## Development workflow

```bash
npm install
npm run dev          # stdio server from TypeScript (tsx)
npm run build        # emit dist/
npm start            # node dist/index.js
npm run lint         # ESLint
npm run docs:schemas # refresh docs/generated/tool-schemas.json after Zod changes
npm test             # full Vitest suite
npm run test:unit    # exclude *.integration.test.ts
npm run test:integration   # integration-style tests (many need rg)
```

If every `npm` command prints **`Unknown env config "devdir"`**, see [Troubleshooting](#troubleshooting) (unset `npm_config_devdir`).

Source layout highlights: `src/index.ts` (entry), `src/server.ts` (MCP server + tool registration), `src/lib/*` (search runners, paths, process layer, parsers), `src/tools/*` (Zod I/O schemas), `test/fixtures/workspace/` (bundled fixtures). See **[docs/contributing.md](docs/contributing.md)** for a feature → file map.

---

## Local testing

```bash
export RG_MCP_ALLOWED_ROOTS="$PWD"
npm run build
npm start
```

In another terminal, exercise tools via your MCP client, or run the automated suite:

```bash
npm test
```

Integration tests under `test/integration/` and `src/lib/*.integration.test.ts` use `describe.skipIf(!hasRg)` when ripgrep is absent; GNU grep–specific behavior is covered separately.

---

## Troubleshooting

| Symptom | What to check |
|---------|----------------|
| **`path_error` / path outside roots** | Paths must resolve under **`RG_MCP_ALLOWED_ROOTS`**. Use the same **canonical** paths the server resolved at startup (`realpath`); agents should reuse `rootsSearched` from prior responses when narrowing with `root`. |
| **Zero matches unexpectedly** | `path`, `pathFilter`, `root`, or globs may narrow too far. **`totalMatchCount === 0`** with **`completedSuccessfully: true`** is valid — not a transport error. |
| **Regex tools fail with grep backend** | **`search_regex`**, regex **`count_matches`**, and regex **`search_in_files`** need **ripgrep**. Install `rg` or set **`RG_MCP_BACKEND=rg`**. |
| **Many tests skipped or integration failures** | Full **`npm test`** expects **`rg`** on `PATH`. Use **`npm run test:unit`** when ripgrep is unavailable; run **`npm test`** in CI or locally with `rg` installed. |
| **Server exits at startup with grep** | **`RG_MCP_BACKEND=grep`** (or `auto` without `rg`) requires **GNU** grep (`grep --version`). macOS BSD grep alone is not enough. |
| **`npm warn Unknown env config "devdir"`** | Something set **`npm_config_devdir`** / **`NPM_CONFIG_DEVDIR`** (some IDE sandboxes do this for node-gyp). npm no longer treats it as a valid config key. From this repo use **`sh scripts/npm.sh run build`** (and substitute any `npm` subcommand), or run **`env -u npm_config_devdir -u NPM_CONFIG_DEVDIR npm run build`**, or remove the vars from your shell profile / IDE env. |

For **which source file to edit**, see [docs/contributing.md](docs/contributing.md).

---

## Example MCP tool calls

Clients send JSON **arguments** per tool. Examples (illustrative shapes):

**Literal search in `src`, TypeScript only**

```json
{
  "name": "search_text",
  "arguments": {
    "pattern": "TODO(ipolyzos)",
    "path": "src",
    "includeGlob": ["**/*.ts"],
    "caseSensitive": false,
    "maxResults": 50
  }
}
```

**Regex with multiline**

```json
{
  "name": "search_regex",
  "arguments": {
    "pattern": "interface\\s+\\w+\\s*\\{[\\s\\S]*?\\}",
    "path": "packages/api",
    "multiline": true,
    "maxResults": 20
  }
}
```

**Counts grouped by file**

```json
{
  "name": "count_matches",
  "arguments": {
    "pattern": "import\\s+\\{",
    "queryMode": "regex",
    "groupByFile": true,
    "includeGlob": ["*.tsx"]
  }
}
```

**Scoped file patterns (`search_in_files`)**

```json
{
  "name": "search_in_files",
  "arguments": {
    "pattern": "deprecated",
    "queryMode": "text",
    "fileIncludeGlobs": ["**/*.rs", "**/*.toml"],
    "excludeGlob": ["**/target/**"]
  }
}
```

---

## Example outputs

Successful tools return **`structuredContent`** (and duplicate JSON in `content` for older hosts). Shape is **schema v1** — core fields:

- `schemaVersion`, `tool`, `backend` (`rg` | `grep`), `queryMode`
- `rootsSearched`, `pattern`, optional `includePatterns` / `excludePatterns` / `pathScope`
- `totalMatchCount`, `truncated`, optional `truncationReason`
- `warnings[]`, `completedSuccessfully`

**Example (abridged `search_text` success)**

```json
{
  "schemaVersion": 1,
  "tool": "search_text",
  "backend": "rg",
  "queryMode": "text",
  "rootsSearched": ["/home/you/project"],
  "pattern": "TODO",
  "includePatterns": ["**/*.ts"],
  "pathScope": "src",
  "totalMatchCount": 2,
  "truncated": false,
  "warnings": [],
  "completedSuccessfully": true,
  "matches": [
    {
      "path": "src/app.ts",
      "line": 42,
      "column": 5,
      "matchText": "TODO",
      "snippet": "    // TODO: revisit"
    }
  ],
  "perFile": [
    { "path": "src/app.ts", "matchCount": 2 }
  ]
}
```

**Example — validation error (text `content`; not success body)**

```json
{
  "error": "invalid_arguments",
  "message": "Request failed input validation. Fix fields listed in details.",
  "details": [
    {
      "code": "custom",
      "path": ["path"],
      "message": "path must be relative to a configured root: no .. segments, no absolute paths (including Windows drive or UNC prefixes)."
    }
  ]
}
```

**Example — path error from execution**

```json
{
  "error": "path_error",
  "code": "path_outside_roots",
  "message": "Path is not under any configured allowed root...",
  "hint": "The path or explicit root must resolve under RG_MCP_ALLOWED_ROOTS (same canonical paths as server config)."
}
```

---

## Structured JSON vs raw grep output

**Raw ripgrep (default text mode)** — easy for humans, brittle for tools:

```text
src/auth.ts:88:    if (!token) throw new Error('missing');
```

You still need to split on `:` (breaking when the line or path contains `:`), infer exit semantics, cap output yourself, and you lose column positions unless you switch formats.

**rg-mcp `structuredContent`** — one object with typed `matches[]`, optional **`column`** (from `--json` submatches), **`truncated`** / **`truncationReason`**, **`warnings`** for grep fallback or parse bounds, and **`completedSuccessfully`** so **“exit 1 = no matches”** is not confused with infrastructure failure.

Same search, conceptually:

| Concern | Raw `rg` | rg-mcp |
|---------|----------|--------|
| Path safety | Up to caller | Enforced roots + validation |
| Output cap | Manual | `maxResults` + `RG_MCP_MAX_OUTPUT_BYTES` |
| Columns | Requires `--json` parsing | Included when `backend` is `rg` |
| No matches vs error | Remember exit `1` vs `2+` | `totalMatchCount === 0` + `completedSuccessfully` |
| Agent parsing | Regex over lines | JSON schema v1 |

---

## Limitations

- **Not a full LSP or IDE index** — No symbol graph; linear search with ripgrep/grep semantics.
- **Rust regex only** for `search_regex` / regex `count_matches` / regex `search_in_files` (`--engine default`), not PCRE2 or JS RegExp.
- **Pattern length** capped at **2000** chars at the API; NUL and raw newlines are rejected in regex unless `multiline: true`.
- **Grep fallback** is narrower: no regex tools, no `includeHidden`, different glob semantics; see matrix below.
- **Grep line parse** breaks on unusual paths with `:` in the filename.
- **Symlinks / odd layouts** — Roots are canonicalized; edge cases follow Node `path` + `realpath` behavior (documented in architecture doc).

---

## Fallback: ripgrep vs GNU grep

When `RG_MCP_BACKEND=auto` and `rg` is missing, the server selects **GNU grep** and verifies it at startup. Non-GNU `grep` causes **configuration failure**.

| Capability | ripgrep | GNU grep fallback |
|------------|---------|-------------------|
| Literal search | `--json`, optional **column** | Line parse; **no column** |
| Regex search | Supported | **Not supported** (`search_regex` / regex modes fail structured) |
| `count_matches` regex | Supported | **Not supported** |
| `count_matches` text totals-only | `--stats --quiet` | Still enumerates matches in output (cost scales with hits); warned |
| Globs | `--glob` | `--include` / `--exclude` (different rules) |
| `includeHidden` | `--hidden` | **Rejected** with explicit error |

`structuredContent` shape is unchanged (`backend: "grep"`); **`warnings`** describe fallback behavior.

---

## Roadmap ideas

- Optional **binary allowlist** (`rg` / `grep` absolute paths) for hardened deployments.
- **Concurrency / rate limits** per MCP session when many parallel tool calls are issued.
- Richer **error taxonomy** mapping ripgrep stderr to stable `toolErrorCode` values.
- **Workspace-relative** presets or project config discovery (still bounded by explicit roots).
- Optional **telemetry hooks** (stderr-only audit lines) without logging raw search patterns.

---

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
