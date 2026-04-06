# Development

Workflow for working on text-search-mcp from a checkout. Code map and PR checklist: [contributing.md](contributing.md). Common issues: [troubleshooting.md](troubleshooting.md).

---

## Development workflow

```bash
npm install
npm run dev          # stdio server from TypeScript (tsx)
npm run build        # emit dist/
npm start            # node dist/index.js
npm run lint         # ESLint
npm run docs:schemas # refresh docs/generated/tool-schemas.json after Zod changes
npm test             # full Vitest suite
npm run test:unit    # exclude *.integration.test.ts
npm run test:integration   # integration-style tests (many need rg)
```

If every `npm` command prints **`Unknown env config "devdir"`**, see [troubleshooting.md](troubleshooting.md) (unset `npm_config_devdir`).

Source layout highlights: `src/index.ts` (entry), `src/server.ts` (MCP server + tool registration), `src/lib/*` (search runners, paths, process layer, parsers), `src/tools/*` (Zod I/O schemas), `test/fixtures/workspace/` (bundled fixtures). See **[contributing.md](contributing.md)** for a feature → file map.

---

## Local testing

```bash
export TEXT_SEARCH_MCP_ALLOWED_ROOTS="$PWD"
npm run build
npm start
```

In another terminal, exercise tools via your MCP client, or run the automated suite:

```bash
npm test
```

Integration tests under `test/integration/` and `src/lib/*.integration.test.ts` use `describe.skipIf(!hasRg)` when ripgrep is absent; GNU grep–specific behavior is covered separately.
