import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  PathError,
  assertRelativeSearchPath,
  isPathInsideRoot,
  resolveAllowedRootSubset,
  resolveExplicitSearchFiles,
  resolveSearchTargets,
} from './paths.js';

describe('isPathInsideRoot', () => {
  it('allows root itself and nested paths', () => {
    const root = '/project';
    expect(isPathInsideRoot(root, '/project')).toBe(true);
    expect(isPathInsideRoot(root, '/project/src')).toBe(true);
    expect(isPathInsideRoot(root, '/project/../project/src')).toBe(true);
  });

  it('rejects siblings and prefixes', () => {
    expect(isPathInsideRoot('/project', '/project2')).toBe(false);
    expect(isPathInsideRoot('/project', '/proj')).toBe(false);
    expect(isPathInsideRoot('/project', '/')).toBe(false);
  });
});

describe('assertRelativeSearchPath', () => {
  it('allows simple relative paths', () => {
    expect(() => assertRelativeSearchPath('src')).not.toThrow();
    expect(() => assertRelativeSearchPath(path.join('src', 'foo'))).not.toThrow();
  });

  it('rejects absolute paths', () => {
    expect(() => assertRelativeSearchPath('/etc/passwd')).toThrow(PathError);
    try {
      assertRelativeSearchPath('/etc');
    } catch (e) {
      expect(e).toBeInstanceOf(PathError);
      expect((e as PathError).code).toBe('path_not_relative');
    }
  });

  it('rejects traversal segments', () => {
    expect(() => assertRelativeSearchPath('..')).toThrow(PathError);
    expect(() => assertRelativeSearchPath('foo/../../etc')).toThrow(PathError);
  });
});

describe('resolveSearchTargets', () => {
  it('returns all roots when subpath omitted', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-a-'));
    const b = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-b-'));
    const targets = await resolveSearchTargets([a, b], undefined);
    expect(new Set(targets)).toEqual(new Set([path.resolve(a), path.resolve(b)]));
  });

  it('resolves nested directory under a root', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-root-'));
    await mkdir(path.join(root, 'src', 'nested'), { recursive: true });
    const targets = await resolveSearchTargets([root], path.join('src', 'nested'));
    expect(targets).toHaveLength(1);
    expect(targets[0]).toBe(path.join(root, 'src', 'nested'));
  });

  it('rejects path traversal', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-tr-'));
    await expect(resolveSearchTargets([root], '..')).rejects.toMatchObject({
      code: 'path_traversal',
    });
    await expect(resolveSearchTargets([root], 'foo/../../etc')).rejects.toMatchObject({
      code: 'path_traversal',
    });
  });

  it('rejects absolute subpaths', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-abs-'));
    await expect(resolveSearchTargets([root], '/etc/passwd')).rejects.toMatchObject({
      code: 'path_not_relative',
    });
  });
});

describe('resolveAllowedRootSubset', () => {
  it('returns full list when root omitted', async () => {
    const a = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rs-a-'));
    const b = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rs-b-'));
    const roots = [path.resolve(a), path.resolve(b)];
    await expect(resolveAllowedRootSubset(roots, undefined)).resolves.toEqual(roots);
  });

  it('returns single canonical root when it matches config', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rs-one-'));
    const canon = path.resolve(root);
    await expect(resolveAllowedRootSubset([canon], canon)).resolves.toEqual([canon]);
  });

  it('rejects root not in allowlist', async () => {
    const allowed = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rs-ok-'));
    const other = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-rs-bad-'));
    await expect(resolveAllowedRootSubset([path.resolve(allowed)], path.resolve(other))).rejects.toMatchObject(
      { code: 'path_outside_roots' },
    );
  });
});

describe('resolveExplicitSearchFiles', () => {
  it('resolves and sorts file paths', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-ex-'));
    await writeFile(path.join(root, 'a.txt'), 'x', 'utf8');
    const r = path.resolve(root);
    const files = await resolveExplicitSearchFiles([r], ['a.txt']);
    expect(files).toEqual([path.join(r, 'a.txt')]);
  });

  it('rejects directories with path_not_file', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'text-search-mcp-exd-'));
    await mkdir(path.join(root, 'sub'), { recursive: true });
    const r = path.resolve(root);
    await expect(resolveExplicitSearchFiles([r], ['sub'])).rejects.toMatchObject({
      code: 'path_not_file',
    });
  });
});
