import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // DB-backed tests snapshot/wipe/restore shared tables; running test files in
    // parallel lets one file's restore resurrect another file's mid-test rows.
    fileParallelism: false,
  },
});
