import { describe, expect, it } from 'vitest';

/**
 * DB-backed round-trip test (T304 acceptance).
 * Skips automatically when DATABASE_URL is not set (CI), so run it with:
 *   DATABASE_URL=postgres://leet:leet@localhost:5433/leet_anki pnpm vitest run tests/backup-roundtrip.test.ts
 *
 * The test restores the original state in a finally block, so it is safe to re-run.
 */
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('export → wipe → import round trip', () => {
  it('reproduces identical state', async () => {
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');

    const first = await getExportPayload();

    try {
      const { db } = await import('../lib/db/client');
      const { attempts, progress } = await import('../lib/db/schema');
      await db.delete(attempts);
      await db.delete(progress);

      const wiped = await getExportPayload();
      expect(wiped.progress).toHaveLength(0);
      expect(wiped.attempts).toHaveLength(0);

      const result = await applyImportPayload(first);
      expect(result.progress).toBe(first.progress.length);
      expect(result.attempts).toBe(first.attempts.length);
      expect(result.skippedSlugs).toEqual([]);

      const second = await getExportPayload();
      expect(second.progress).toEqual(first.progress);
      expect(second.attempts).toEqual(first.attempts);
      expect(second.settings).toEqual(first.settings);
    } finally {
      await applyImportPayload(first);
    }
  });
});
