function formatUnknown(err: unknown): string {
  if (err instanceof Error) return err.stack ?? err.message;
  return JSON.stringify(err);
}

/** All diagnostics go to stderr; stdout is reserved for MCP. */
export function logInfo(message: string, context?: Record<string, unknown>): void {
  const line =
    context === undefined
      ? `[rg-mcp] ${message}`
      : `[rg-mcp] ${message} ${JSON.stringify(context)}`;
  console.error(line);
}

export function logError(message: string, err: unknown): void {
  console.error(`[rg-mcp] ERROR ${message}:`, formatUnknown(err));
}
