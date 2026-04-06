# Troubleshooting

Common symptoms when running or developing text-search-mcp. Configuration reference: [user-guide.md](user-guide.md). Which file to edit: [contributing.md](contributing.md).

| Symptom | What to check |
|---------|----------------|
| **`path_error` / path outside roots** | Paths must resolve under **`TEXT_SEARCH_MCP_ALLOWED_ROOTS`** (legacy **`RG_MCP_ALLOWED_ROOTS`**). Use the same **canonical** paths the server resolved at startup (`realpath`); agents should reuse `rootsSearched` from prior responses when narrowing with `root`. |
| **Zero matches unexpectedly** | `path`, `pathFilter`, `root`, or globs may narrow too far. **`totalMatchCount === 0`** with **`completedSuccessfully: true`** is valid — not a transport error. |
| **Regex tools fail with grep backend** | **`search_regex`**, regex **`count_matches`**, and regex **`search_in_files`** need **ripgrep**. Install `rg` or set **`TEXT_SEARCH_MCP_BACKEND=rg`** (legacy **`RG_MCP_BACKEND`**). |
| **Many tests skipped or integration failures** | Full **`npm test`** expects **`rg`** on `PATH`. Use **`npm run test:unit`** when ripgrep is unavailable; run **`npm test`** in CI or locally with `rg` installed. |
| **Server exits at startup with grep** | **`TEXT_SEARCH_MCP_BACKEND=grep`** (legacy **`RG_MCP_BACKEND`**, or `auto` without `rg`) requires **GNU** grep (`grep --version`). macOS BSD grep alone is not enough. |
| **`npm warn Unknown env config "devdir"`** | Something set **`npm_config_devdir`** / **`NPM_CONFIG_DEVDIR`** (some IDE sandboxes do this for node-gyp). npm no longer treats it as a valid config key. From this repo use **`sh scripts/npm.sh run build`** (and substitute any `npm` subcommand), or run **`env -u npm_config_devdir -u NPM_CONFIG_DEVDIR npm run build`**, or remove the vars from your shell profile / IDE env. |

For **which source file to edit**, see [contributing.md](contributing.md).
