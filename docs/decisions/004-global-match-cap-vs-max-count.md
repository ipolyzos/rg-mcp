# ADR 004: Parser-side global match cap vs ripgrep --max-count

## Status

Accepted

## Context

Ripgrep’s **`--max-count`** limits matches **per file**, not **globally** across
the repository. LLM workflows need a deterministic **total** cap to bound
stdout and response size.

## Decision

Enforce **`maxResults`** (and server **`maxResults`**) primarily **while parsing**
the **`rg --json`** stream (and grep line parser), stopping when the cap is
reached. Do not rely on **`--max-count`** as a substitute for global limits.

## Consequences

- **Pros:** Predictable **`truncated`** / **`match_limit`** semantics for clients.
- **Cons:** The child process may continue briefly until the stream is closed;
  early process kill is an optional trade-off (speed vs parse edge cases).
