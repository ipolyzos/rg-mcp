function formatUnknown(err: unknown): string {
  if (err instanceof Error) return err.stack ?? err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** All diagnostics go to stderr; stdout is reserved for MCP JSON-RPC. */
export function logInfo(message: string, context?: Record<string, unknown>): void {
  let suffix = '';
  if (context !== undefined) {
    try {
      suffix = ` ${JSON.stringify(context)}`;
    } catch {
      suffix = ' [context omitted: not JSON-serializable]';
    }
  }
  console.error(`[rg-mcp] ${message}${suffix}`);
}

export function logError(message: string, err: unknown): void {
  console.error(`[rg-mcp] ERROR ${message}:`, formatUnknown(err));
}
