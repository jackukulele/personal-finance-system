import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.{ts,tsx}', 'jobs/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Each worker boots PGlite (WASM); too many in parallel starve each other on laptops.
    maxWorkers: 4,
    setupFiles: ['tests/db/close-after-each.ts'],
  },
});
