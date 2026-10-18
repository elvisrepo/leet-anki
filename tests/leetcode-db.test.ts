import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('problem description cache', () => {
  it('saves, loads and restores a cached description', async () => {
    const { db } = await import('../lib/db/client');
    const { problemDescriptions, problems } = await import('../lib/db/schema');
    const { getProblemDescription, saveProblemDescription } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');

    const rows = await db.select({ id: problems.id }).from(problems).orderBy(problems.id).limit(1);
    const problemId = rows[0].id;
    const before = await getProblemDescription(problemId);

    try {
      expect(await getProblemDescription(problemId)).toEqual(before);

      await saveProblemDescription(problemId, '<p>first</p>');
      const saved = await getProblemDescription(problemId);
      expect(saved?.html).toBe('<p>first</p>');

      await saveProblemDescription(problemId, '<p>second</p>');
      expect((await getProblemDescription(problemId))?.html).toBe('<p>second</p>');
    } finally {
      if (before) {
        await db
          .update(problemDescriptions)
          .set({ html: before.html, fetchedAt: new Date(before.fetchedAt) })
          .where(eq(problemDescriptions.problemId, problemId));
      } else {
        await db
          .delete(problemDescriptions)
          .where(eq(problemDescriptions.problemId, problemId));
      }
    }
  });
});
