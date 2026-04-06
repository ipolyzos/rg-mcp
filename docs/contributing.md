# Contributing to text-search-mcp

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
- **CI / JUnit:** `npm run test:ci` — same as a full test run plus `reports/junit.xml` (ignored by git). **GitHub Actions** runs on **every branch** (push and pull request): a **`build`** job (`lint:ci`, TypeScript with problem matchers) and a **`test`** job (`test:ci`, JUnit artifact, Checks) on **Node 20.x and 22.x** (`test` waits for all `build` matrix legs). Locally use `npm run lint` unless you need the GitHub-focused ESLint formatter (`lint:ci`).

---

## Checks before opening a PR

```bash
npm run lint
npm run docs:schemas  # if tool-inputs / tool-outputs Zod changed
npm test
npm run test:ci       # optional: matches CI test reporter + JUnit output
npm run build
```

If **`npm`** warns about **`Unknown env config "devdir"`** (common in some IDE environments), use **`sh scripts/npm.sh run lint`** (etc.) or unset **`npm_config_devdir`** — see [troubleshooting.md](troubleshooting.md).

If you change **JSON shape** or **`schemaVersion`**, update [architecture.md](architecture.md), [client-contract.md](client-contract.md), and user-facing docs ([README.md](../README.md), [user-guide.md](user-guide.md), [examples.md](examples.md) as needed), run **`npm run docs:schemas`** and commit [generated/tool-schemas.json](generated/tool-schemas.json) if it changes, and add an entry under **Unreleased** in [CHANGELOG.md](../CHANGELOG.md).

---

## Branch protection (maintainers)

To block merges when CI is red, in the GitHub repo: **Settings → Branches → Branch protection rule** for `main` (or your default branch). Enable **Require status checks to pass before merging** and select the **`Build (Node 20.x)`**, **`Build (Node 22.x)`**, **`Test (Node 20.x)`**, and **`Test (Node 22.x)`** checks (names must match the workflow job labels). Optionally require the markdown link check when docs change. After workflow changes, you may need one green run before new check names appear in the pick list.
