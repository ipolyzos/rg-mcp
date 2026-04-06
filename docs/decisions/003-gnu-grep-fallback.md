# ADR 003: GNU grep only when backend is grep

## Status

Accepted

## Context

BSD `grep` and GNU `grep` differ in flags and behavior. Supporting every `grep`
variant complicates argv construction and testing.

## Decision

When **`TEXT_SEARCH_MCP_BACKEND`** (legacy **`RG_MCP_BACKEND`**) resolves to **`grep`**, startup runs **`grep --version`**
and requires an identifiable **GNU** implementation. Non-GNU grep fails
configuration fast.

## Consequences

- **Pros:** Predictable fallback argv (`--include`, `--exclude`, etc.).
- **Cons:** macOS users must install GNU grep or use **`rg`** / **`auto`**.
