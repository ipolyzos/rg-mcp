import type { ToolContext } from '../../types.js';
import type { SearchTextInput } from '../tool-inputs.js';
import type { SearchTextOutput } from '../tool-outputs.js';
import { placeholderMeta } from './meta.js';

export async function executeSearchText(
  ctx: ToolContext,
  input: SearchTextInput,
): Promise<SearchTextOutput> {
  return {
    kind: 'search_text',
    ...placeholderMeta(ctx),
    pattern: input.pattern,
    matches: [],
  };
}
