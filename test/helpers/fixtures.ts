import { fileURLToPath } from 'node:url';
import * as path from 'node:path';

/** Canonical directory for bundled fixture files (checked into the repo). */
export const FIXTURE_WORKSPACE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../fixtures/workspace',
);
