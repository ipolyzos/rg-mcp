# Contributing to rg-mcp

Layering and security boundaries are described in [architecture.md](architecture.md). Use this page as a **code map** when changing behavior.

**Also see:** [client-contract.md](client-contract.md) (errors + schema v1), [SECURITY.md](../SECURITY.md), [releasing.md](releasing.md), [decisions/README.md](decisions/README.md).

---

## Where to change what

| If you are changing… | Start here |
|---------------------|------------|
| MCP tool names, registration, input/output JSON Schema | `src/tools/register-tools.ts`, `src/server.ts` |
| Zod field rules for tool arguments (paths, globs, pattern length) | `src/tools/tool-inputs.ts`, `src/lib/input-validation.ts` |
| Zod / TypeScript shape of `structuredContent` | `src/tools/tool-outputs.ts`, `src/types.ts` |
| MCP error payloads (`path_error`, `invalid_arguments`, …) | `src/tools/tool-errors.ts` |
| Root allowlist, containment, `path` / `explicitFiles` resolution | `src/lib/paths.ts` |
| Spawning `rg` / `grep`, exit-code analysis, stdout/stderr caps | `src/lib/process.ts` |
| Fixed-string search (`search_text`) | `src/lib/literal-search.ts`, `src/lib/rg-literal-args.ts`, `src/tools/handlers/search-text.ts` |
| Regex search (`search_regex`) | `src/lib/regex-search.ts`, `src/lib/rg-regex-args.ts`, `src/lib/regex-validate.ts`, `src/tools/handlers/search-regex.ts` |
| Count tools (`count_matches`) | `src/lib/count-matches-run.ts`, `src/lib/rg-count-args.ts`, `src/lib/rg-count-parse.ts`, `src/tools/handlers/count-matches.ts` |
| Scoped file search (`search_in_files`) | `src/lib/search-in-files-run.ts`, `src/lib/rg-in-files-args.ts`, `src/lib/search-in-files-globs.ts`, `src/tools/handlers/search-in-files.ts` |
| Ripgrep JSON parsing, line caps | `src/lib/rg-json-parse.ts` |
| Shared match rows, truncation flags, path display in results | `src/lib/match-list-from-parse.ts`, `src/lib/match-paths.ts`, `src/lib/truncation-from-subprocess.ts`, `src/lib/output.ts` |
| Env-based config and backend resolution | `src/lib/config.ts`, `src/lib/backend.ts` |
| GNU grep probes and user-facing fallback warnings | `src/lib/grep-capabilities.ts`, `src/lib/grep-fallback.ts` |

---

## Tests

- **Unit / fast:** `npm run test:unit` — skips `*.integration.test.ts`.
- **Integration:** `npm test` or `npm run test:integration` — many cases require `rg` on `PATH`; some tests skip when ripgrep is missing.
- **CI / JUnit:** `npm run test:ci` — same as a full test run plus `reports/junit.xml` (ignored by git). GitHub Actions on `main` and PRs runs lint, build, and this script; the workflow uploads the XML as an artifact and publishes a **Checks** entry so failures are visible on the commit.

---

## Checks before opening a PR

```bash
npm run lint
npm run docs:schemas  # if tool-inputs / tool-outputs Zod changed
npm test
npm run test:ci       # optional: matches CI test reporter + JUnit output
npm run build
```

If **`npm`** warns about **`Unknown env config "devdir"`** (common in some IDE environments), use **`sh scripts/npm.sh run lint`** (etc.) or unset **`npm_config_devdir`** — see README [Troubleshooting](../README.md#troubleshooting).

If you change **JSON shape** or **`schemaVersion`**, update [architecture.md](architecture.md), [client-contract.md](client-contract.md), and [README.md](../README.md), run **`npm run docs:schemas`** and commit [generated/tool-schemas.json](generated/tool-schemas.json) if it changes, and add an entry under **Unreleased** in [CHANGELOG.md](../CHANGELOG.md).
