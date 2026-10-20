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

      await saveProblemDescription(problemId, '<p>first</p>', 'class Solution:\n    pass');
      const saved = await getProblemDescription(problemId);
      expect(saved?.html).toBe('<p>first</p>');
      expect(saved?.python3).toBe('class Solution:\n    pass');

      await saveProblemDescription(problemId, '<p>second</p>', '');
      const updated = await getProblemDescription(problemId);
      expect(updated?.html).toBe('<p>second</p>');
      expect(updated?.python3).toBe('');
    } finally {
      if (before) {
        await db
          .update(problemDescriptions)
          .set({
            html: before.html,
            python3: before.python3,
            fetchedAt: new Date(before.fetchedAt),
          })
          .where(eq(problemDescriptions.problemId, problemId));
      } else {
        await db
          .delete(problemDescriptions)
          .where(eq(problemDescriptions.problemId, problemId));
      }
    }
  });
});
