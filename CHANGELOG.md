# Changelog

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
**Tool `structuredContent` and MCP error shapes** are versioned via
`schemaVersion` in each result; breaking changes there must be called out
explicitly.

## [Unreleased]

## [0.2.0] — 2026-04-06

### Changed

- **GitHub repository** renamed to **[ipolyzos/text-search-mcp](https://github.com/ipolyzos/text-search-mcp)**; `package.json` repository URLs, SECURITY, issue templates, and markdown link-check config updated (`ipolyzos/rg-mcp` redirects but links now target the canonical URL).
- **Project and package rename:** **rg-mcp** → **text-search-mcp** — MCP `serverInfo.name`, npm **`name`**, CLI **`text-search-mcp`**, stderr log prefix, and docs. Environment variables prefer **`TEXT_SEARCH_MCP_*`**; **`RG_MCP_*`** remain supported as legacy aliases. TypeScript exports use **`TextSearchMcp*`** naming; **`TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION`** replaces **`RG_MCP_RESULT_SCHEMA_VERSION`** (JSON `schemaVersion` stays **`1`** for consumers).
- GitHub Actions **CI**: separate **`build`** (lint + TypeScript) and **`test`** (Vitest + JUnit) jobs; **`test`** depends on **`build`**. Status check names are **`Build (Node …)`** and **`Test (Node …)`**.

## [0.1.2] — 2026-03-28

### Changed

- **Documentation:** README is a short entry point (install, one MCP stdio example, links). Long-form content lives under **`docs/`**: [user-guide.md](docs/user-guide.md), [examples.md](docs/examples.md), [troubleshooting.md](docs/troubleshooting.md), [limitations.md](docs/limitations.md), [development.md](docs/development.md), and [docs/README.md](docs/README.md) as an index. [deployment.md](docs/deployment.md) and [contributing.md](docs/contributing.md) link to the new pages; [architecture.md](docs/architecture.md) references the grep fallback matrix in `limitations.md`.

## [0.1.1] — 2026-03-28

### Added

- GitHub Actions **CI**: all-branch triggers; **Node 20.x / 22.x** matrix; ESLint (`eslint-formatter-gha`) and **tsc** problem matchers for inline annotations; JUnit from `npm run test:ci`; **Checks** via `EnricoMi/publish-unit-test-result-action`; `.node-version` for local Node 22; **`workflow_dispatch`** on CI and markdown-link workflows for manual runs.
- `scripts/npm.sh` — run npm without legacy `npm_config_devdir` (avoids IDE/sandbox warning).
- `docs/contributing.md` — map from concern to source files, test commands, PR checks.
- `CHANGELOG.md` — release and schema notes for consumers.
- README — table of contents, stdio MCP host configuration example, troubleshooting.
- `SECURITY.md`, `docs/client-contract.md`, `docs/releasing.md`, `docs/deployment.md`, `docs/decisions/` (ADRs), `docs/generated/tool-schemas.json` + `npm run docs:schemas`, Dockerfile, `CODE_OF_CONDUCT.md`, GitHub PR/issue templates, markdown link CI (`.github/workflows/markdown-links.yml`).

### Fixed

- `docs/contributing.md` — link to `CHANGELOG.md` uses `../CHANGELOG.md` so link checks and readers resolve from `docs/`.

## [0.1.0] — 2026-03-28

Initial release as published to npm / tagged baseline.
