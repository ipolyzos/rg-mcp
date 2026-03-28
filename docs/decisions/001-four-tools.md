# ADR 001: Four tools instead of one generic search

## Status

Accepted

## Context

MCP clients need predictable JSON and safe defaults. A single mega-tool with many
optional modes tends to blur validation (e.g. literal vs regex quoting) and
makes capability matrices harder to document.

## Decision

Expose **four tools**: `search_text`, `search_regex`, `count_matches`,
`search_in_files`, each with a focused Zod input schema and discriminated output
(`tool` field).

## Consequences

- **Pros:** Clear contracts; literals never go through regex engines; grep
  fallback rules differ per tool without combinatorial flags.
- **Cons:** More registration and test surface; clients must know which tool to call.
