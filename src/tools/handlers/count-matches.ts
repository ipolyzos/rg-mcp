import type { ToolContext } from '../../types.js';
import type { CountMatchesInput } from '../tool-inputs.js';
import type { CountMatchesOutput } from '../tool-outputs.js';
import { placeholderMeta } from './meta.js';

export async function executeCountMatches(
  ctx: ToolContext,
  input: CountMatchesInput,
): Promise<CountMatchesOutput> {
  return {
    kind: 'count_matches',
    ...placeholderMeta(ctx),
    pattern: input.pattern,
    groupByFile: input.groupByFile,
    byFile: [],
    totalMatches: 0,
  };
}
