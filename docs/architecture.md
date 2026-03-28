# rg-mcp architecture

stdio MCP server: **read-only** search with an explicit filesystem allowlist, **structured JSON** tool results, and **no shell** around ripgrep/grep.

---

## 1. Layered architecture

| Layer | Responsibility |
|--------|------------------|
| **Transport** | `StdioServerTransport`: stdin/stdout are MCP JSON-RPC only; nothing else on stdout. |
| **MCP surface** | `McpServer`: tool definitions, Zod/JSON Schema for inputs and outputs. |
| **Tool handlers** | Thin: validate args → search runner (e.g. `runSearchText`) → return `structuredContent`. |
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

Discriminated by `tool` (and mirrored in Zod `outputSchema`). Source of truth: `src/types.ts` + `src/tools/tool-outputs.ts`.

- **`schemaVersion`:** currently `1`; bump only on breaking JSON shape changes.
- **`backend`:** `rg` or `grep` (binary used for this call).
- **`completedSuccessfully`:** `true` when the tool run finished without infrastructure errors. **`totalMatchCount === 0`** means no results—**not** an error. Use MCP `isError` / `execution_failed` for hard failures.
- **`truncated` / `truncationReason`:** set when output or parsing was cut short (`output_byte_limit`, `match_limit`, `timeout`, `line_parse_limit`).
- **`warnings`:** truncation, stderr summaries, grep fallback caveats, stub mode, etc.

```typescript
type SearchBackendId = 'rg' | 'grep';
type QueryMode = 'text' | 'regex';

interface RgMcpResultCommon {
  schemaVersion: 1;
  backend: SearchBackendId;
  queryMode: QueryMode;
  rootsSearched: string[];
  pattern: string;
  includePatterns?: string[];
  excludePatterns?: string[];
  pathScope?: string;
  totalMatchCount: number;
  truncated: boolean;
  truncationReason?:
    | 'output_byte_limit'
    | 'match_limit'
    | 'timeout'
    | 'line_parse_limit';
  warnings: string[];
  completedSuccessfully: boolean;
}

interface MatchRecord {
  path: string;
  line: number;
  column?: number;
  matchText: string;
  snippet: string;
}

interface FileMatchAggregation {
  path: string;
  matchCount: number;
}

interface SearchTextToolResult extends RgMcpResultCommon {
  tool: 'search_text';
  queryMode: 'text';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

interface SearchRegexToolResult extends RgMcpResultCommon {
  tool: 'search_regex';
  queryMode: 'regex';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

interface CountMatchesToolResult extends RgMcpResultCommon {
  tool: 'count_matches';
  queryMode: QueryMode;
  groupByFile: boolean;
  filesWithMatches: number;
  byFile: FileMatchAggregation[];
}

interface SearchInFilesToolResult extends RgMcpResultCommon {
  tool: 'search_in_files';
  queryMode: 'text';
  fileIncludeGlobs: string[];
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}
```

Helpers: `src/lib/output.ts` (`buildCommonResult`, `searchMatchToRecord`, `aggregateMatchRecordsByPath`, parsers); `src/lib/rg-count-parse.ts` for `count_matches` stats / `path:count` lines.

---

## 3. Config model

| Field | Role |
|--------|------|
| `roots` | Non-empty allowlist; every search path must resolve under one of these. |
| `maxResults` | Hard cap on match rows (or count aggregation) per tool call. |
| `maxOutputBytes` | Max bytes read from child stdout. |
| `maxFileBytes` | Maps to ripgrep `--max-filesize`; bound for grep where possible. |
| `maxSnippetLength` | Truncate line text in parsers → `MatchRecord.snippet` (and often `matchText`). |
| `processTimeoutMs` | Wall-clock limit; kill child, set `truncationReason: 'timeout'`. |
| `backend` | `rg` / `grep` / `auto` (prefer `rg` when present). |

Invalid config → log to **stderr** and exit non-zero **before** stdio negotiation.

---

## 4. Tool handler boundaries

| Tool | Semantics | Delegates to |
|------|-----------|----------------|
| `search_text` | Fixed-string search | `runSearchText` (`rg -F`, `grep -F`) |
| `search_regex` | Regex search | `runSearchRegex` (`rg --json --engine default`, `grep` unsupported) |
| `count_matches` | Match counts | `runCountMatches` (`rg --count-matches`; totals-only adds `--stats --quiet`; text-mode grep uses `grep -Fro`) |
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

1. **stdout byte cap** → stop reading; `truncated`, `truncationReason: 'output_byte_limit'`.
2. **Match cap** while parsing **`rg --json`** stream (`type: match`): stop appending matches; optionally terminate child early (trade-off: speed vs deterministic partial stream).
3. **Snippet length** → truncate `snippet` / `matchText` with explicit ellipsis; optional note in `warnings`.
4. **count_matches:** cap `byFile` length or total counted rows with the same `truncated` semantics.

Prefer **parser-side** global match limits; `rg --max-count` is per-file, not a global substitute.

---

## 9. `rg` JSON vs text mode

| Case | Mode |
|------|------|
| `search_text`, `search_regex`, `search_in_files` with `rg` | **`--json`** line-delimited records: stable `path`, `line_number`, `lines.text`, optional submatch offsets → `column`. |
| `count_matches` with `rg` | **`--count-matches`** (incompatible with `--json`); totals-only parses the **`--stats`** block; grouped mode parses `path:count` lines. |
| **grep** fallback | Line-oriented `file:line:text` parsed into `SearchMatch` → `MatchRecord`; **never** return raw stream as the structured payload. |
| Debugging | If JSON parse fails, surface a **short** diagnostic in `warnings`, not a dump of stdout. |

---

## 10. Stable, LLM-friendly outputs

- Primary payload: **`structuredContent`** matching the Zod schemas above; duplicate `content` text optional for older hosts.
- **Determinism:** sort `matches` by `(path, line, column)` if the backend order is undefined; document if relying on `rg` order.
- **Truncation:** always set `truncated` and `truncationReason` when results are incomplete.
- **Soft issues:** `warnings[]` (stderr snippets, fallback limitations)—keep short.
- **Versioning:** required `schemaVersion` on every payload (currently `1`).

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

The server registers the four tools above with validated inputs and `tool`-discriminated outputs. **`search_text`**, **`search_regex`**, and **`count_matches`** use **PathGuard** and **ProcessRunner** (`runRipgrepJson` for search tools; `count_matches` uses plain `rg` stdout from `--count-matches`). **`search_in_files`** remains a stub until wired.
