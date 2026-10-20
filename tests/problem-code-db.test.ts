import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('problem code drafts', () => {
  it('saves, updates and restores the working draft', async () => {
    const { db } = await import('../lib/db/client');
    const { problemCode, problems } = await import('../lib/db/schema');
    const { getProblemCode, saveProblemCode } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');

    const rows = await db.select({ id: problems.id }).from(problems).orderBy(problems.id).limit(1);
    const problemId = rows[0].id;
    const before = await getProblemCode(problemId);

    try {
      expect(await getProblemCode(problemId)).toBe(before);

      await saveProblemCode(problemId, 'print(1)\n');
      expect(await getProblemCode(problemId)).toBe('print(1)\n');

      await saveProblemCode(problemId, 'print(2)\n');
      expect(await getProblemCode(problemId)).toBe('print(2)\n');
    } finally {
      if (before === null) {
        await db.delete(problemCode).where(eq(problemCode.problemId, problemId));
      } else {
        await saveProblemCode(problemId, before);
      }
    }
  });
});
