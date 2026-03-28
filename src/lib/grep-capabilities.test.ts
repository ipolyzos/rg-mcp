import { describe, expect, it } from 'vitest';
import { inferGrepCapabilitiesFromVersionOutput } from './grep-capabilities.js';

describe('inferGrepCapabilitiesFromVersionOutput', () => {
  it('detects GNU grep from typical --version banner', () => {
    const c = inferGrepCapabilitiesFromVersionOutput('grep (GNU grep) 3.11\nCopyright…', '');
    expect(c.isGnuGrep).toBe(true);
    expect(c.versionLine).toBe('grep (GNU grep) 3.11');
  });

  it('rejects BusyBox-style output', () => {
    const c = inferGrepCapabilitiesFromVersionOutput('grep: unrecognized option: version', '');
    expect(c.isGnuGrep).toBe(false);
  });

  it('uses stderr when stdout empty', () => {
    const c = inferGrepCapabilitiesFromVersionOutput('', 'grep (GNU grep) 3.10');
    expect(c.isGnuGrep).toBe(true);
  });
});
