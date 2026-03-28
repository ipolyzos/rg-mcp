import type { ToolContext } from '../../types.js';
import type { SearchInFilesInput } from '../tool-inputs.js';
import type { SearchInFilesOutput } from '../tool-outputs.js';
import { placeholderMeta } from './meta.js';

export async function executeSearchInFiles(
  ctx: ToolContext,
  input: SearchInFilesInput,
): Promise<SearchInFilesOutput> {
  const out: SearchInFilesOutput = {
    kind: 'search_in_files',
    ...placeholderMeta(ctx),
    pattern: input.pattern,
    fileIncludeGlobs: [...input.fileIncludeGlobs],
    matches: [],
  };
  if (input.pathFilter !== undefined) {
    out.pathFilter = input.pathFilter;
  }
  return out;
}
