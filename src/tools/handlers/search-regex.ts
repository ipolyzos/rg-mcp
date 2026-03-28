import { runSearchRegex } from '../../lib/regex-search.js';
import type { ToolContext } from '../../types.js';
import type { SearchRegexInput } from '../tool-inputs.js';
import type { SearchRegexOutput } from '../tool-outputs.js';

export async function executeSearchRegex(
  ctx: ToolContext,
  input: SearchRegexInput,
): Promise<SearchRegexOutput> {
  return runSearchRegex(ctx, input);
}
