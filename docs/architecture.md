# text-search-mcp architecture

stdio MCP server: **read-only** search with an explicit filesystem allowlist, **structured JSON** tool results, and **no shell** around ripgrep/grep.

---

## 1. Layered architecture

Concrete modules live under `src/`; names below match what you will find in the tree (see also [contributing.md](contributing.md)).

| Layer | Responsibility |
|--------|------------------|
| **Transport** | `StdioServerTransport` in `src/server.ts`: stdin/stdout are MCP JSON-RPC only; nothing else on stdout. |
| **MCP surface** | `McpServer` in `src/server.ts`; tool schemas in `src/tools/register-tools.ts` (Zod input/output, JSON Schema). |
| **Tool handlers** | `src/tools/handlers/*.ts`: thin wrappers — validate args → call a search runner → return `structuredContent`. |
| **Search runners** | `src/lib/literal-search.ts` (`runSearchText`), `regex-search.ts` (`runSearchRegex`), `count-matches-run.ts` (`runCountMatches`), `search-in-files-run.ts` (`runSearchInFiles`). Build argv via `rg-*-args.ts`, interpret `process.ts` results, map to shared types. |
| **Path rules** | `src/lib/paths.ts`: resolve roots, search targets, explicit files; containment after `realpath`. Invalid scope → `path_error` from `src/tools/tool-errors.ts`. |
| **Process layer** | `src/lib/process.ts`: `spawn(..., { shell: false })`, byte limits, timeouts; `runRipgrepJson`, `runGrepSearch`, `analyzeRipgrepRun`, etc. |
| **Config** | `src/lib/config.ts` + `src/lib/backend.ts`: loaded at startup; fail fast before listening. |

```
  stdin/stdout (MCP only)
        │
        ▼
   server.ts (McpServer + transport)
        │
        ▼
   register-tools.ts ──► tools/handlers/*.ts
                              │
                              ▼
                        lib/*-search*.ts, count-matches-run.ts
                              │
              paths.ts ◄──────┴──────► process.ts ──► rg │ grep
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

interface TextSearchMcpResultCommon {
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

interface SearchTextToolResult extends TextSearchMcpResultCommon {
  tool: 'search_text';
  queryMode: 'text';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

interface SearchRegexToolResult extends TextSearchMcpResultCommon {
  tool: 'search_regex';
  queryMode: 'regex';
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}

interface CountMatchesToolResult extends TextSearchMcpResultCommon {
  tool: 'count_matches';
  queryMode: QueryMode;
  groupByFile: boolean;
  filesWithMatches: number;
  byFile: FileMatchAggregation[];
}

interface SearchInFilesToolResult extends TextSearchMcpResultCommon {
  tool: 'search_in_files';
  queryMode: QueryMode;
  fileIncludeGlobs: string[];
  matches: MatchRecord[];
  perFile?: FileMatchAggregation[];
}
```

**Shared helpers (non-exhaustive):**

| Concern | Module |
|--------|--------|
| Common result envelope, grep line parse, re-exports | `src/lib/output.ts` |
| Ripgrep `--json` stream → `SearchMatch` | `src/lib/rg-json-parse.ts` |
| Match list: relativized paths, warnings, truncation from parse + subprocess | `src/lib/match-list-from-parse.ts`, `src/lib/match-paths.ts`, `src/lib/truncation-from-subprocess.ts` |
| `maxResults` / stderr capture budget | `src/lib/search-bounds.ts` |
| `search_in_files` include globs + extensions | `src/lib/search-in-files-globs.ts` |
| `count_matches` stats and `path:count` lines | `src/lib/rg-count-parse.ts` |
| GNU grep caveat strings | `src/lib/grep-fallback.ts` |
| Regex pre-validation (Rust-regex-oriented) | `src/lib/regex-validate.ts` |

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

**GNU grep probe:** If the resolved backend is `grep`, startup runs `grep --version` and requires a **GNU grep** identity; otherwise configuration fails fast. Tool results use `warnings` for fallback limits (see [limitations.md](limitations.md)).

Invalid config → log to **stderr** and exit non-zero **before** stdio negotiation.

**Security snapshot:** No shell subprocesses; path and glob validation in Zod + `paths.ts`; stdout byte caps; JSONL lines capped in `rg-json-parse`; MCP tool errors return typed payloads (`path_error`, `invalid_arguments`, `regex_validation`) from `tool-errors.ts`.

---

## 4. Tool handler boundaries

| Tool | Semantics | Delegates to |
|------|-----------|----------------|
| `search_text` | Fixed-string search | `runSearchText` (`rg -F`, `grep -F`) |
| `search_regex` | Regex search | `runSearchRegex` (`rg --json --engine default`, `grep` unsupported) |
| `count_matches` | Match counts | `runCountMatches` (`rg --count-matches`; totals-only adds `--stats --quiet`; text-mode grep uses `grep -Fro`) |
| `search_in_files` | Text or regex search scoped by **file globs**, **extensions**, and/or **explicitFiles** + optional path filter | `runSearchInFiles` (`rg --json`; grep text-only) |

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
| grep fallback (GNU only) | Runs without `rg` | Weaker glob/regex/column; `includeHidden` rejected on grep |
| Strict relative path API | Stronger safety | More friction for odd symlink layouts |
| Four tools vs one generic tool | Clear contracts, safer literals | More registration and test surface |

Rationale for several choices is recorded as short ADRs under [docs/decisions/](decisions/README.md).

---

## See also

- [Client contract](client-contract.md) — `structuredContent`, error JSON, truncation reasons.
- [Security policy](../SECURITY.md) — reporting and threat model.

---

## Current code note

The server registers the four tools above with validated inputs and `tool`-discriminated outputs. Match-list tools call `runRipgrepJson` or `runGrepSearch` from **`src/lib/process.ts`**. **`count_matches`** with ripgrep uses `runProcess` + `analyzeRipgrepRun` on **`rg`** stdout from `--count-matches` / `--stats` (no `--json` on that code path).
