# text-search-mcp

**Read-only code search over [Model Context Protocol](https://modelcontextprotocol.io) (stdio)** — backed by [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) with an optional **GNU grep** fallback. Hosts (IDEs, agents, scripts) get **validated, schema-versioned JSON** instead of ad-hoc shell pipelines.

**Docs:** [Documentation index](docs/README.md) · [User guide](docs/user-guide.md) · [Examples](docs/examples.md) · [Troubleshooting](docs/troubleshooting.md) · [Architecture](docs/architecture.md) · [Contributing](docs/contributing.md) · [CHANGELOG](CHANGELOG.md)

**Reference:** [Client contract](docs/client-contract.md) (schema v1 + errors) · [Security](SECURITY.md) · [Deployment](docs/deployment.md) · [Releasing](docs/releasing.md) · [ADRs](docs/decisions/README.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Generated tool JSON Schema](docs/generated/tool-schemas.json)

---

## Installation

**Requirements:** Node.js **≥ 20.11** · `rg` strongly recommended on `PATH` · if the backend resolves to grep, **GNU grep** must be detected (`grep --version`).

From a checkout or published package:

```bash
npm install
npm run build
```

Global or monorepo usage after build:

```bash
npm link   # optional: makes `text-search-mcp` available on PATH
```

The **`text-search-mcp`** binary is declared in `package.json` (`bin` → `dist/index.js`). Set **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** (or `TEXT_SEARCH_MCP_CONFIG`) before clients connect; **`RG_MCP_*` variables remain supported** as legacy aliases. Full env tables and behavior: **[docs/user-guide.md](docs/user-guide.md)**.

---

## Connecting an MCP client (stdio)

The server speaks MCP over **stdin/stdout**. Configure the host with a **command**, optional **`args`**, and **environment** (at minimum **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** for real workspaces).

**Example — local checkout** (use absolute paths on your machine):

```json
{
  "mcpServers": {
    "text-search-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/text-search-mcp/dist/index.js"],
      "env": {
        "TEXT_SEARCH_MCP_ALLOWED_ROOTS": "/absolute/path/to/repo"
      }
    }
  }
}
```

- **Cursor:** merge the `text-search-mcp` entry into `mcpServers` in Cursor MCP settings (user or project).
- **Other hosts:** same idea — `command` + `args` + `env`; avoid unnecessary shell wrappers so arguments are not re-parsed.

Prefer **`npm run build`** so `dist/index.js` exists. After changing roots or upgrading the server, **restart the MCP session** so the host spawns a new process. More tool examples and response shapes: **[docs/examples.md](docs/examples.md)**.

---

## Learn more

| Topic | Document |
|-------|----------|
| Tools, safety, roots, configuration | [docs/user-guide.md](docs/user-guide.md) |
| Sample tool calls and response shapes | [docs/examples.md](docs/examples.md) |
| Common failures (`path_error`, grep vs rg, npm) | [docs/troubleshooting.md](docs/troubleshooting.md) |
| Caveats, grep fallback, roadmap ideas | [docs/limitations.md](docs/limitations.md) |
| Development and tests | [docs/development.md](docs/development.md) |
| Stdio checklist, Docker | [docs/deployment.md](docs/deployment.md) |
| Code map and PR expectations | [docs/contributing.md](docs/contributing.md) |

---

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
