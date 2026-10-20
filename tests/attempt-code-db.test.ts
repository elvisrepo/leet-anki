import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('attempt code snapshots', () => {
  it('stores code and duration on an attempt and exposes them in history', async () => {
    const { db } = await import('../lib/db/client');
    const { attempts, problems } = await import('../lib/db/schema');
    const { getAttemptCode, getProblemDetail } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');

    const rows = await db
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .orderBy(problems.id)
      .limit(1);
    const problem = rows[0];
    const code = 'def solve():\n    # attempt-code-test\n    return 646\n';
    let attemptId: number | null = null;

    try {
      const [inserted] = await db
        .insert(attempts)
        .values({
          problemId: problem.id,
          studyDate: '2026-01-01',
          outcome: 'independent',
          durationSeconds: 646,
          code,
        })
        .returning({ id: attempts.id });
      attemptId = inserted.id;

      expect(await getAttemptCode(attemptId)).toBe(code);

      const detail = await getProblemDetail(problem.slug);
      const entry = detail?.history.find((row) => row.id === attemptId);
      expect(entry).toMatchObject({
        durationSeconds: 646,
        hasCode: true,
      });
    } finally {
      if (attemptId !== null) {
        await db.delete(attempts).where(eq(attempts.id, attemptId));
      }
    }
  });
});
