import { mkdir, mkdtemp } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import { resolveSearchTargets } from './paths.js';

describe('resolveSearchTargets', () => {
  it('returns all roots when subpath omitted', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-a-'));
    const b = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-b-'));
    const targets = await resolveSearchTargets([a, b], undefined);
    expect(new Set(targets)).toEqual(new Set([path.resolve(a), path.resolve(b)]));
  });

  it('resolves nested directory under a root', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-root-'));
    await mkdir(path.join(root, 'src', 'nested'), { recursive: true });
    const targets = await resolveSearchTargets([root], path.join('src', 'nested'));
    expect(targets).toHaveLength(1);
    expect(targets[0]).toBe(path.join(root, 'src', 'nested'));
  });

  it('rejects path traversal', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-tr-'));
    await expect(resolveSearchTargets([root], '..')).rejects.toThrow(/root/);
    await expect(resolveSearchTargets([root], 'foo/../../etc')).rejects.toThrow(
      /outside the root|contain \.\. segments/,
    );
  });

  it('rejects absolute subpaths', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'rg-mcp-abs-'));
    await expect(resolveSearchTargets([root], '/etc/passwd')).rejects.toThrow(/relative/);
  });
});
