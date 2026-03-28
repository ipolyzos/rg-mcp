# ADR 002: Rust regex (ripgrep default engine) for regex tools

## Status

Accepted

## Context

JavaScript `RegExp` and PCRE2 differ from ripgrep’s default **Rust regex** engine.
Pretending they are identical causes silent semantic drift.

## Decision

Document that **`search_regex`**, regex **`count_matches`**, and regex
**`search_in_files`** use ripgrep **`--engine default`** (Rust regex), not
PCRE2. Pre-validate with JS **`RegExp`** only as a best-effort early error.

## Consequences

- **Pros:** Honest behavior; matches what `rg` executes.
- **Cons:** Users cannot assume JS regex parity; multiline and advanced features need explicit tool flags.
