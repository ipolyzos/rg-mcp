# User guide

Concepts, tools, safety, allowlisted roots, and configuration for **text-search-mcp**. Quick install and MCP wiring: [README.md](../README.md). Deployment checklist: [deployment.md](deployment.md). Structured payloads and errors: [client-contract.md](client-contract.md).

---

## What it does

text-search-mcp runs as a single Node.js process that speaks MCP on **stdin/stdout**. It exposes four search tools that:

- Restrict all filesystem access to **configured allowlisted roots** (directories you explicitly permit).
- Spawn **only** `rg` or `grep` via `child_process.spawn` with **`shell: false`** and argv arrays (no shell injection surface).
- Return **`structuredContent`** matching Zod **schema v1** (`tool`, `schemaVersion`, `backend`, matches, truncation flags, warnings, etc.).

Logging and diagnostics use **stderr** only so **stdout** stays dedicated to MCP JSON-RPC.

---

## Why it exists

Raw invocations of `grep` / `rg` from LLM-driven workflows tend to fail in the same ways: unbounded output, ambiguous paths, pipe-to-shell mistakes, and outputs that are painful to parse reliably. text-search-mcp centralizes **policy** (roots, caps, timeouts) and **parsing** (ripgrep `--json` when available) behind a small, typed tool surface so clients can rely on **deterministic shapes** and **explicit failure modes** instead of scraping text.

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
| **Size / time** | `TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES`, `TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS`, `TEXT_SEARCH_MCP_MAX_RESULTS`, `TEXT_SEARCH_MCP_MAX_FILE_SIZE`, `TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH` (legacy `RG_MCP_*` aliases honored); ripgrep JSON lines over **2 Mi** characters skipped; GNU grep parse lines over **512k** characters skipped (`warnings` explain partial parses). |
| **Errors** | Typed MCP error payloads: `invalid_arguments` (Zod `details`), `path_error` (`code` + `hint`), `regex_validation`, `execution_failed`. |

**GNU grep caveat:** line-based grep output is parsed as `path:line:text` from the **first** colon. File names containing `:` can mis-parse; prefer ripgrep when possible.

Full user-facing caveats and the grep comparison matrix: **[limitations.md](limitations.md)**. Implementation detail: **[architecture.md](architecture.md)**.

---

## How allowed roots work

1. **Startup** — You configure one or more **existing directories** via `TEXT_SEARCH_MCP_ALLOWED_ROOTS` (or `TEXT_SEARCH_MCP_CONFIG` / `TEXT_SEARCH_MCP_ROOTS`). **Legacy:** `RG_MCP_ALLOWED_ROOTS`, `RG_MCP_CONFIG`, and `RG_MCP_ROOTS` remain supported when the `TEXT_SEARCH_MCP_*` equivalents are unset (see configuration table). Each entry is normalized with `realpath`, must be a directory, and duplicates collapse.
2. **Scope of search** — By default, tools search **all** configured roots. Optional tool argument **`root`** narrows execution to a **single** root; the value must be the **same canonical path** the server resolved at startup (agents should reuse paths from deployment docs or prior responses’ `rootsSearched`).
3. **Subpaths** — `path`, `pathFilter`, and `explicitFiles` entries are **relative** segments (e.g. `src`, `packages/foo`). They are joined only under an allowed root and must stay inside it after normalization.
4. **No arbitrary filesystem** — There is no API to pass `/etc/passwd` or `../../outside`; invalid combinations yield `path_error` with a stable `code` for clients.

---

## Configuration

Environment variables override values from optional JSON config (`TEXT_SEARCH_MCP_CONFIG`, legacy `RG_MCP_CONFIG`) when set. For each row, **legacy** variables are read only when the primary name is unset (or for roots, when earlier-priority lists are empty).

| Variable | Legacy alias | Purpose |
|----------|----------------|---------|
| `TEXT_SEARCH_MCP_CONFIG` | `RG_MCP_CONFIG` | Path to JSON config file |
| `TEXT_SEARCH_MCP_ALLOWED_ROOTS` | `RG_MCP_ALLOWED_ROOTS` | Comma- or `;`-separated directory list (**preferred**) |
| `TEXT_SEARCH_MCP_ROOTS` | `RG_MCP_ROOTS` | Additional roots source when `*_ALLOWED_ROOTS` is unset |
| `TEXT_SEARCH_MCP_MAX_RESULTS` | `RG_MCP_MAX_RESULTS` | Max matches returned per call (default `200`) |
| `TEXT_SEARCH_MCP_MAX_FILE_SIZE` | `RG_MCP_MAX_FILE_SIZE` | Bytes → ripgrep `--max-filesize` (default 1 MiB) |
| `TEXT_SEARCH_MCP_MAX_FILE_BYTES` | `RG_MCP_MAX_FILE_BYTES` | Alias for `*_MAX_FILE_SIZE` |
| `TEXT_SEARCH_MCP_MAX_SNIPPET_LENGTH` | `RG_MCP_MAX_SNIPPET_LENGTH` | Max characters per match line / snippet (default `400`) |
| `TEXT_SEARCH_MCP_MAX_SNIPPET` | `RG_MCP_MAX_SNIPPET` | Alias for `*_MAX_SNIPPET_LENGTH` |
| `TEXT_SEARCH_MCP_BACKEND` | `RG_MCP_BACKEND` | `rg`, `grep`, or `auto` (default **`auto`**; prefers `rg`; `grep` requires **GNU grep** at startup) |
| `TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS` | `RG_MCP_PROCESS_TIMEOUT_MS` | Subprocess wall clock (default `120000`) |
| `TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES` | `RG_MCP_MAX_OUTPUT_BYTES` | Max captured stdout per subprocess (default 8 MiB) |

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
