import type { ToolContext } from '../../types.js';
import type { SearchRegexInput } from '../tool-inputs.js';
import type { SearchRegexOutput } from '../tool-outputs.js';
import { placeholderMeta } from './meta.js';

export async function executeSearchRegex(
  ctx: ToolContext,
  input: SearchRegexInput,
): Promise<SearchRegexOutput> {
  return {
    kind: 'search_regex',
    ...placeholderMeta(ctx),
    pattern: input.pattern,
    matches: [],
  };
}
