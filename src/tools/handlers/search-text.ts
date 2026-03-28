import { createStubSearchTextResult } from '../../lib/output.js';
import type { ToolContext } from '../../types.js';
import type { SearchTextInput } from '../tool-inputs.js';
import type { SearchTextOutput } from '../tool-outputs.js';

export async function executeSearchText(
  ctx: ToolContext,
  input: SearchTextInput,
): Promise<SearchTextOutput> {
  return createStubSearchTextResult(ctx, input);
}
