import { runSearchText } from '../../lib/literal-search.js';
import type { ToolContext } from '../../types.js';
import type { SearchTextInput } from '../tool-inputs.js';
import type { SearchTextOutput } from '../tool-outputs.js';

export async function executeSearchText(
  ctx: ToolContext,
  input: SearchTextInput,
): Promise<SearchTextOutput> {
  return runSearchText(ctx, input);
}
