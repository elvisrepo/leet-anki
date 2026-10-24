import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // DB-backed tests snapshot/wipe/restore shared tables; running test files in
    // parallel lets one file's restore resurrect another file's mid-test rows.
    fileParallelism: false,
  },
});
