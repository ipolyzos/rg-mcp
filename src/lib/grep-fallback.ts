/**
 * User-visible copy for the GNU grep fallback path (`backend: 'grep'`).
 * Ripgrep remains preferred when `TEXT_SEARCH_MCP_BACKEND=auto` (legacy `RG_MCP_BACKEND`) and `rg` is on PATH.
 */

import type { ToolContext } from '../types.js';

/** Always prepended (after any tool-specific notes) when tools run on GNU grep. */
export const GREP_FALLBACK_BANNER =
  'GNU grep fallback (ripgrep not selected or unavailable): line-style output only—no per-match column metadata or ripgrep JSON events; glob include/exclude semantics follow GNU grep and may differ from ripgrep.';

export const INCLUDE_HIDDEN_UNSUPPORTED_ON_GREP =
  'includeHidden is not supported with GNU grep fallback (cannot match ripgrep --hidden semantics). Use ripgrep (`TEXT_SEARCH_MCP_BACKEND=rg` or `auto` with rg on PATH) or omit includeHidden.';

export const GREP_COUNT_TOTALS_PERF_WARNING =
  'count_matches on GNU grep: groupByFile:false still runs a match-enumerating grep (`-o`); cost grows with total hits, unlike ripgrep totals via `--stats --quiet`.';

/** Optional: surface detected grep identity in warnings for debugging. */
export function grepVersionCapabilityWarning(ctx: ToolContext): string | undefined {
  if (ctx.backend !== 'grep' || ctx.grepCapabilities?.versionLine === undefined) return undefined;
  return `grep --version: ${ctx.grepCapabilities.versionLine}`;
}

export function prependGrepFallbackWarnings(
  ctx: ToolContext,
  warnings: string[],
): string[] {
  if (ctx.backend !== 'grep') return [...warnings];
  const extra: string[] = [GREP_FALLBACK_BANNER];
  const ver = grepVersionCapabilityWarning(ctx);
  if (ver !== undefined) extra.push(ver);
  return [...extra, ...warnings];
}
