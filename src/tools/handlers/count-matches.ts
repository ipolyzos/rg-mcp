import { createStubCountMatchesResult } from '../../lib/output.js';
import type { ToolContext } from '../../types.js';
import type { CountMatchesInput } from '../tool-inputs.js';
import type { CountMatchesOutput } from '../tool-outputs.js';

export async function executeCountMatches(
  ctx: ToolContext,
  input: CountMatchesInput,
): Promise<CountMatchesOutput> {
  return createStubCountMatchesResult(ctx, input);
}
