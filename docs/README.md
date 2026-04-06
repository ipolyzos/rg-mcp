# text-search-mcp documentation

Index of project docs. **Quick start:** [README.md](../README.md) (install + MCP stdio snippet).

| Document | Purpose |
|----------|---------|
| [user-guide.md](user-guide.md) | What/why, design principles, **tools**, **safety**, allowlisted **roots**, **environment** / config JSON. |
| [examples.md](examples.md) | Sample tool arguments, **`structuredContent`**, errors, structured vs raw grep. |
| [troubleshooting.md](troubleshooting.md) | **`path_error`**, grep vs rg, tests, **`npm_config_devdir`**. |
| [limitations.md](limitations.md) | Caveats, **ripgrep vs GNU grep** matrix, roadmap ideas. |
| [development.md](development.md) | **Dev commands**, local **`npm start`**, test layout. |
| [architecture.md](architecture.md) | Layering, boundaries, implementation detail. |
| [client-contract.md](client-contract.md) | **`structuredContent`**, **`truncationReason`**, MCP **error** JSON (`path_error`, …). |
| [generated/tool-schemas.json](generated/tool-schemas.json) | JSON Schema for tool I/O (regenerate: **`npm run docs:schemas`**). |
| [deployment.md](deployment.md) | Stdio checklist, **Dockerfile**, mounts, env. |
| [releasing.md](releasing.md) | Version bump, CHANGELOG, npm publish, **`schemaVersion`**. |
| [decisions/](decisions/README.md) | ADRs. |
| [contributing.md](contributing.md) | Feature → **file map**, tests, branch protection. |

Repo root: [SECURITY.md](../SECURITY.md), [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md), [CHANGELOG.md](../CHANGELOG.md).
