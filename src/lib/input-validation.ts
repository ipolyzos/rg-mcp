/**
 * Shared validation for tool inputs (Zod refinements and security helpers).
 * Kept separate from `tool-inputs.ts` for unit testing without pulling in full schemas.
 */

/** Glob / --glob values must stay relative; `..` and absolute anchors are rejected. */
export function isUnsafeRelativeGlob(g: string): boolean {
  if (g.includes('..')) return true;
  if (g.startsWith('/') || g.startsWith('\\')) return true;
  return false;
}

/**
 * User path scopes (`path`, `pathFilter`, `explicitFiles[]`) — reject absolute and traversal.
 * Also rejects Windows `C:\` and UNC `\\` prefixes so clients cannot name arbitrary filesystem roots.
 */
export function isUnsafeRelativeUserPath(p: string): boolean {
  const t = p.trim();
  if (t.startsWith('/') || t.includes('..')) return true;
  if (/^[A-Za-z]:[\\/]/.test(t)) return true;
  if (t.startsWith('\\\\')) return true;
  return false;
}
