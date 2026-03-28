import { createStubSearchInFilesResult } from '../../lib/output.js';
import type { ToolContext } from '../../types.js';
import type { SearchInFilesInput } from '../tool-inputs.js';
import type { SearchInFilesOutput } from '../tool-outputs.js';

export async function executeSearchInFiles(
  ctx: ToolContext,
  input: SearchInFilesInput,
): Promise<SearchInFilesOutput> {
  return createStubSearchInFilesResult(ctx, input);
}
