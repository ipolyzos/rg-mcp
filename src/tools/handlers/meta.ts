import { toPublicBackend } from '../../lib/backend.js';
import type { ToolContext } from '../../types.js';

const STUB =
  'Search execution is not implemented yet; this response is a structured stub only.';

export function placeholderMeta(ctx: ToolContext): {
  readonly backend: 'ripgrep' | 'grep';
  readonly truncated: false;
  readonly warnings: string[];
} {
  return {
    backend: toPublicBackend(ctx.backend),
    truncated: false,
    warnings: [STUB],
  };
}
