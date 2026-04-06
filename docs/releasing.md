# Releasing text-search-mcp

## Preconditions

- Default branch green: **`npm run lint`**, **`npm test`**, **`npm run build`**.
- [CHANGELOG.md](../CHANGELOG.md) updated: move items from **Unreleased** under a dated version heading.
- If **JSON shape** or MCP error payloads change, update [client-contract.md](client-contract.md) and bump **`TEXT_SEARCH_MCP_RESULT_SCHEMA_VERSION`** in [`src/types.ts`](../src/types.ts) (major consumer-facing change).

## Version bump

1. Set **`version`** in [`package.json`](../package.json) (semver).
2. Commit: `chore: release vX.Y.Z` (or `Release vX.Y.Z`) including CHANGELOG + version.
3. Tag: `git tag vX.Y.Z` (match `package.json`, leading `v`).
4. Push branch and tags: `git push origin main && git push origin vX.Y.Z`.

## npm

From a clean working tree after tag:

```bash
npm publish --access public
```

`prepack` runs **`npm run build`** so `dist/` is fresh.

## Generated docs

After changing Zod tool schemas, refresh machine-readable output:

```bash
npm run docs:schemas
```

Commit [`docs/generated/tool-schemas.json`](generated/tool-schemas.json) when it differs.

## Checklist

- [ ] CHANGELOG section for this version.
- [ ] README / client-contract if behavior or schema changed.
- [ ] `docs:schemas` output committed if inputs/outputs changed.
- [ ] Tag matches published npm version.
