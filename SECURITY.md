# Security policy

## Supported versions

Security fixes are applied to the **latest minor release** on the default branch.
Published npm versions are tagged in git; use the newest `0.x` release for
production.

## Reporting a vulnerability

Please report security-sensitive issues **privately** so we can assess and ship a
fix before public disclosure.

1. **Preferred:** Use [GitHub Security Advisories](https://github.com/ipolyzos/text-search-mcp/security/advisories/new) for this repository (if enabled for your account).
2. **Alternative:** Open a regular issue labeled `security` only if you cannot use private advisories — avoid posting exploit details in public comments until acknowledged.

Include: affected version or commit, reproduction steps, and impact (confidentiality / integrity / availability), without weapons-grade exploit dumps.

Typical response: triage within several business days; critical issues prioritized.

## Threat model (summary)

text-search-mcp is designed as a **read-only** MCP server:

- **Filesystem:** Searches are restricted to configured **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** (legacy **`RG_MCP_ALLOWED_ROOTS`**; canonical directories at startup). Tool arguments cannot escape to arbitrary paths when validation and path resolution behave as documented.
- **Subprocess:** Only **`rg`** or **`grep`** is spawned with **`shell: false`** and **argv arrays** — no shell interpolation of user patterns.
- **Transport:** MCP runs on **stdin/stdout**; logs use **stderr**. A compromised host process could still exfiltrate data via tools — **trust the MCP client and machine boundary** like any local agent.

### Out of scope (by design)

We do **not** claim:

- **Sandbox isolation** of the `rg` / `grep` binaries beyond OS process limits and configured timeouts / byte caps.
- **Content safety** of repository data returned to the client (search results may include secrets in code).
- **Network egress** control from the search process itself (ripgrep/grep do not call the network in normal use; a malicious **binary** on `PATH` is a host compromise).

### Hardening hints

- Prefer **`TEXT_SEARCH_MCP_BACKEND=rg`** and pin **`rg`** / **`grep`** paths in hardened environments if you add a binary allowlist feature later (legacy **`RG_MCP_BACKEND`**).
- Run with **least-privilege OS user** and minimal **read** access to only the roots that must be searchable.
- Do not pass untrusted **config files** with expanded `allowedRoots` beyond what operators intend.

For architecture detail, see [docs/architecture.md](docs/architecture.md).
