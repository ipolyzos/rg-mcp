# Client contract (schema v1)

Canonical TypeScript types: [`src/types.ts`](../src/types.ts). Zod mirrors:
[`tool-outputs.ts`](../src/tools/tool-outputs.ts), [`tool-inputs.ts`](../src/tools/tool-inputs.ts).

Machine-readable JSON Schema for tools: [`generated/tool-schemas.json`](generated/tool-schemas.json) (regenerate with `npm run docs:schemas`).

---

## Success payload (`structuredContent`)

Every successful tool call returns **`structuredContent`** shaped as one of four
variants, discriminated by **`tool`**.

| Field | Meaning |
|-------|---------|
| **`schemaVersion`** | Currently **`1`**. Bump only when breaking JSON shape for clients. |
| **`backend`** | **`rg`** or **`grep`** — which binary satisfied this call. |
| **`completedSuccessfully`** | **`true`** when the run finished without infrastructure / tool-error paths. **`false`** may still return a structured body (zero matches vs hard failure — see tool docs). |
| **`totalMatchCount`** | Total matches or aggregated count depending on tool. **`0`** means no matches when **`completedSuccessfully`** is **`true`** — **not** an MCP transport error. |
| **`truncated`** | **`true`** when results or parsing stopped early due to limits. |
| **`truncationReason`** | **`output_byte_limit`** \| **`match_limit`** \| **`timeout`** \| **`line_parse_limit`**. Omitted when not truncated. |
| **`warnings`** | Human-readable footnotes (stderr summaries, grep fallback caveats, parse limits). |
| **`rootsSearched`** | Configured allowed roots (canonical paths) in scope for the call. |

### `queryMode`

| Tool | `queryMode` |
|------|-------------|
| `search_text` | always **`text`** |
| `search_regex` | always **`regex`** |
| `count_matches` | **`text`** or **`regex`** |
| `search_in_files` | **`text`** or **`regex`** |

---

## Error payloads (`content` text JSON)

On validation or execution failures, tools return **`isError: true`** and **`content`**
with **`type: text`** whose **`text`** is a JSON string (pretty-printed) describing the error.

### `invalid_arguments`

Zod rejected the tool arguments.

```json
{
  "error": "invalid_arguments",
  "message": "Request failed input validation. Fix fields listed in details.",
  "details": [ /* Zod issue objects */ ]
}
```

### `path_error`

Path or **`explicitFiles`** resolution failed under allowed roots.

| `code` | Meaning |
|--------|---------|
| `path_not_relative` | User path must be relative to a root (no absolute / UNC / drive paths as API input). |
| `path_traversal` | `..` segments or normalization would escape the root. |
| `path_outside_roots` | Resolved path is not under **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** (legacy **`RG_MCP_ALLOWED_ROOTS`**). |
| `path_not_file` | **`explicitFiles`** entry is missing or not a regular file. |

Payload includes **`message`** and **`hint`** for stable client UX.

### `regex_validation`

Pattern failed pre-check (length, NUL, or best-effort JS RegExp parse). Runtime regex is **Rust (ripgrep)**, not JavaScript.

### `execution_failed`

Unexpected failure (bugs, I/O, unclassified errors). Payload includes **`message`** and **`hint`** to check server stderr.

---

## References

- [architecture.md](architecture.md) — limits order, backends, parsers.
- [SECURITY.md](../SECURITY.md) — reporting and threat model.
