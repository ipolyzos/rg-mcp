# rg-mcp architecture

stdio MCP server: **read-only** search with an explicit filesystem allowlist, **structured JSON** tool results, and **no shell** around ripgrep/grep.

---

## 1. Layered architecture

| Layer | Responsibility |
|--------|------------------|
| **Transport** | `StdioServerTransport`: stdin/stdout are MCP JSON-RPC only; nothing else on stdout. |
| **MCP surface** | `McpServer`: tool definitions, Zod/JSON Schema for inputs and outputs. |
| **Tool handlers** | Thin: validate args → call **SearchService** → return `structuredContent`. |
| **SearchService** | Build argv for `rg` or fallback `grep`, interpret exit codes, apply caps, map to shared result types. |
| **PathGuard** | Resolve and verify all user paths stay under configured roots; actionable errors. |
| **ProcessRunner** | `spawn(command, argv, { shell: false })`, byte limits, timeouts, no string shell. |
| **Config** | Loaded at startup: roots, limits, backend preference; fail fast before listening. |

```
  stdin/stdout (MCP only)
        │
        ▼
   McpServer ──► tool handlers
        │              │
        │              ▼
        │        SearchService ◄── PathGuard
        │              │
        └──────────────┴──► ProcessRunner ──► rg │ grep
```

---

## 2. Shared result types (TypeScript)

Discriminated by `kind` so clients and LLMs can branch predictably.

```typescript
type SearchBackend = 'ripgrep' | 'grep';

interface SearchMeta {
  backend: SearchBackend;
  truncated: boolean;
  truncateReason?:
    | 'output_byte_limit'
    | 'match_limit'
    | 'timeout'
    | 'line_parse_limit';
  warnings: string[];
  durationMs?: number;
}

interface MatchSnippet {
  /** Normalized path (policy: e.g. absolute, stable separators). */
  path: string;
  line: number;
  /** 1-based UTF-8 code unit index when rg submatches provide it; omit for grep. */
  column?: number;
  text: string;
}

interface SearchTextResult extends SearchMeta {
  kind: 'search_text';
  pattern: string;
  matches: MatchSnippet[];
}

interface SearchRegexResult extends SearchMeta {
  kind: 'search_regex';
  pattern: string;
  matches: MatchSnippet[];
}

interface FileCount {
  path: string;
  count: number;
}

interface CountMatchesResult extends SearchMeta {
  kind: 'count_matches';
  pattern: string;
  groupByFile: boolean;
  byFile: FileCount[];
  totalMatches: number;
}

interface SearchInFilesResult extends SearchMeta {
  kind: 'search_in_files';
  pattern: string;
  fileIncludeGlobs: string[];
  pathFilter?: string;
  matches: MatchSnippet[];
}
```

---

## 3. Config model

| Field | Role |
|--------|------|
| `roots` | Non-empty allowlist; every search path must resolve under one of these. |
| `maxResults` | Hard cap on match rows (or count aggregation) per tool call. |
| `maxOutputBytes` | Max bytes read from child stdout. |
| `maxFileBytes` | Maps to ripgrep `--max-filesize`; bound for grep where possible. |
| `maxSnippetLength` | Truncate line text in `MatchSnippet.text`. |
| `processTimeoutMs` | Wall-clock limit; kill child, set `truncateReason: 'timeout'`. |
| `backend` | `rg` / `grep` / `auto` (prefer `rg` when present). |

Invalid config → log to **stderr** and exit non-zero **before** stdio negotiation.

---

## 4. Tool handler boundaries

| Tool | Semantics | Delegates to |
|------|-----------|----------------|
| `search_text` | Fixed-string search | `SearchService.searchText` (`rg -F`, `grep -F`) |
| `search_regex` | Regex search | `SearchService.searchRegex` (PCRE2 via `rg` when available) |
| `count_matches` | Counts only | `SearchService.countMatches` (e.g. `rg` JSON summary / counts; simpler for `grep`) |
| `search_in_files` | Literal search scoped by **file globs** + optional path filter | `SearchService.searchInFiles` |

Handlers **must not** parse argv, spawn processes, or read files directly.

---

## 5. Process execution

- **Only** `child_process.spawn` with `shell: false` and `args` as a **string array**.
- Pattern and paths are separate argv elements; use `--` before pattern for `rg` when needed to avoid flag injection.
- Collect stdout/stderr with **strict byte caps**; on timeout: SIGTERM, then SIGKILL.
- Treat **`rg` exit 1** as “no matches”, not hard failure; **exit 2** (and grep equivalents) as errors surfaced in `warnings` / tool error path.

---

## 6. Root path restrictions

1. **Startup:** resolve config `roots` (e.g. `realpath`); reject duplicates / empty list after normalize.
2. **Per request:** user supplies **relative** segments only (no leading `/`, no `..` segments) unless a deliberate API allows root-relative forms—default is **relative to a chosen root**.
3. For each candidate: `path.resolve(root, candidate)` then verify containment via `path.relative(canonicalRoot, resolved)` not escaping (`..` / absolute leak).
4. **Output paths** use the same normalization policy as input checks so clients can correlate.

---

## 7. Include / exclude globs (safe handling)

- **ripgrep:** `--glob GLOB` for includes; `--glob !GLOB` for excludes (after internal validation).
- **Validation:** cap count and length; reject globs containing `..` or absolute path forms; do not pass globs through a shell.
- **grep:** GNU `--include` / `--exclude` where available; document **reduced** semantics vs `rg` in `warnings` when features drop.

---

## 8. Max result limits (order of enforcement)

1. **stdout byte cap** → stop reading; `truncated`, `truncateReason: 'output_byte_limit'`.
2. **Match cap** while parsing **`rg --json`** stream (`type: match`): stop appending matches; optionally terminate child early (trade-off: speed vs deterministic partial stream).
3. **Snippet length** → truncate `text` with explicit ellipsis; optional note in `warnings`.
4. **count_matches:** cap `byFile` length or total counted rows with the same `truncated` semantics.

Prefer **parser-side** global match limits; `rg --max-count` is per-file, not a global substitute.

---

## 9. `rg` JSON vs text mode

| Case | Mode |
|------|------|
| `search_text`, `search_regex`, `search_in_files` with `rg` | **`--json`** line-delimited records: stable `path`, `line_number`, `lines.text`, optional submatch offsets → `column`. |
| `count_matches` with `rg` | Prefer **JSON**-derived stats or `--count-matches`-style data with a **defined** mapping; avoid ad hoc plaintext. |
| **grep** fallback | Line-oriented `file:line:text` parsed into `MatchSnippet[]`; **never** return raw stream as the structured payload. |
| Debugging | If JSON parse fails, surface a **short** diagnostic in `warnings`, not a dump of stdout. |

---

## 10. Stable, LLM-friendly outputs

- Primary payload: **`structuredContent`** matching the Zod schemas above; duplicate `content` text optional for older hosts.
- **Determinism:** sort `matches` by `(path, line, column)` if the backend order is undefined; document if relying on `rg` order.
- **Truncation:** always set `truncated` and `truncateReason` when results are incomplete.
- **Soft issues:** `warnings[]` (stderr snippets, fallback limitations)—keep short.
- **Versioning:** optional `_schemaVersion` in `SearchMeta` only when breaking shapes ship.

---

## Trade-offs

| Choice | Benefit | Cost |
|--------|---------|------|
| Always `rg --json` when using `rg` | Typed fields, columns, fewer parse bugs | Larger stdout; must cap bytes |
| Kill child early on match cap | Saves work | Partial JSON line; handle parse edge cases |
| grep fallback | Runs without `rg` | Weaker glob/regex/column story |
| Strict relative path API | Stronger safety | More friction for odd symlink layouts |
| Four tools vs one generic tool | Clear contracts, safer literals | More registration and test surface |

---

## Current code note

The repository currently ships a single `code_search` tool. Evolving to this design means splitting implementations into the four tools above, reusing **SearchService**, **PathGuard**, and **ProcessRunner**, and aligning outputs with the `kind` field in section 2.
