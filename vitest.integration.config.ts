import { defineConfig } from 'vitest/config';

/** Integration-style tests (often require `rg` on PATH). */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts', 'src/lib/**/*.integration.test.ts'],
  },
});
