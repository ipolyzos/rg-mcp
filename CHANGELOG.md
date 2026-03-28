# Changelog

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
**Tool `structuredContent` and MCP error shapes** are versioned via
`schemaVersion` in each result; breaking changes there must be called out
explicitly.

## [Unreleased]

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
