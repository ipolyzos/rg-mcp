import { describe, expect, it } from 'vitest';
import { replayBootstrapReady } from './index.ts';

describe('replay bootstrap', () => {
  it('exposes readiness flag', () => {
    expect(replayBootstrapReady).toBe(true);
  });
});
