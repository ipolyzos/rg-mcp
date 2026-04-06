# Deployment notes

Concepts (tools, env, roots): [user-guide.md](user-guide.md).

text-search-mcp is a **stdio** MCP server: the host process spawns **`node dist/index.js`**
(or `text-search-mcp` from `PATH` after `npm link` / global install) with environment
variables set. There is no HTTP listener inside this repository.

## Minimal checklist

1. **Build:** `npm ci && npm run build` — ensure `dist/` exists.
2. **Roots:** Set **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** (legacy **`RG_MCP_ALLOWED_ROOTS`**) to comma-separated absolute directories the server may search (canonical paths after `realpath`).
3. **Backend:** Prefer **`TEXT_SEARCH_MCP_BACKEND=auto`** with **`rg`** on `PATH`, or **`rg`** / **`grep`** explicitly (legacy **`RG_MCP_BACKEND`**).
4. **Limits:** Tune **`TEXT_SEARCH_MCP_MAX_OUTPUT_BYTES`**, **`TEXT_SEARCH_MCP_PROCESS_TIMEOUT_MS`**, **`TEXT_SEARCH_MCP_MAX_RESULTS`** (legacy **`RG_MCP_*`** where applicable) for your workload.
5. **Secrets:** Do not embed API keys in MCP config; secrets belong to the host, not in repo files committed with roots.

## Docker

See the repository **[Dockerfile](../Dockerfile)** for a multi-stage image that
builds `dist/`, installs production dependencies, and includes **`ripgrep`**.
Override **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** at **`docker run`** (legacy **`RG_MCP_ALLOWED_ROOTS`**); mount volumes read-only where possible.

Example:

```bash
docker build -t text-search-mcp:local .
docker run --rm -i \
  -e TEXT_SEARCH_MCP_ALLOWED_ROOTS=/work \
  -v /path/to/repo:/work:ro \
  text-search-mcp:local
```

Use **`-i`** so stdio stays open for MCP.

## Hardening

- Run as **non-root** (the Dockerfile sets `USER node`).
- Mount code **read-only** when the filesystem layout allows it.
- See [SECURITY.md](../SECURITY.md) for threat model and reporting.

## Further reading

- [README.md](../README.md) — install, MCP client JSON example.
- [user-guide.md](user-guide.md) — env and configuration reference.
- [client-contract.md](client-contract.md) — structured results and errors.
