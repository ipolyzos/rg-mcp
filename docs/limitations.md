# Limitations and backends

User-facing caveats, **ripgrep vs GNU grep** behavior, and informal roadmap items. Layering detail: [architecture.md](architecture.md). Error shapes: [client-contract.md](client-contract.md).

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

When `TEXT_SEARCH_MCP_BACKEND=auto` (legacy `RG_MCP_BACKEND`) and `rg` is missing, the server selects **GNU grep** and verifies it at startup. Non-GNU `grep` causes **configuration failure**.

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
