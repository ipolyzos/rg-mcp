# Examples

Sample MCP tool **arguments** and **`structuredContent` / error** shapes (schema v1). Field reference: [client-contract.md](client-contract.md).

---

## MCP tool calls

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
  "hint": "The path or explicit root must resolve under TEXT_SEARCH_MCP_ALLOWED_ROOTS (legacy RG_MCP_ALLOWED_ROOTS; same canonical paths as server config)."
}
```

---

## Structured JSON vs raw grep output

**Raw ripgrep (default text mode)** — easy for humans, brittle for tools:

```text
src/auth.ts:88:    if (!token) throw new Error('missing');
```

You still need to split on `:` (breaking when the line or path contains `:`), infer exit semantics, cap output yourself, and you lose column positions unless you switch formats.

**text-search-mcp `structuredContent`** — one object with typed `matches[]`, optional **`column`** (from `--json` submatches), **`truncated`** / **`truncationReason`**, **`warnings`** for grep fallback or parse bounds, and **`completedSuccessfully`** so **“exit 1 = no matches”** is not confused with infrastructure failure.

Same search, conceptually:

| Concern | Raw `rg` | text-search-mcp |
|---------|----------|--------|
| Path safety | Up to caller | Enforced roots + validation |
| Output cap | Manual | `maxResults` + `TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES` (legacy `RG_MCP_MAX_OUTPUT_BYTES`) |
| Columns | Requires `--json` parsing | Included when `backend` is `rg` |
| No matches vs error | Remember exit `1` vs `2+` | `totalMatchCount === 0` + `completedSuccessfully` |
| Agent parsing | Regex over lines | JSON schema v1 |
