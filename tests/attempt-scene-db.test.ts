import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('attempt scene snapshots', () => {
  it('snapshots the board into attempts and reads it back', async () => {
    const { db } = await import('../lib/db/client');
    const { attempts, designBoards, problems } = await import('../lib/db/schema');
    const { getAttemptScene, saveDesignBoard, snapshotBoardForAttempt } = await import(
      '../lib/queries'
    );
    const { eq, sql } = await import('drizzle-orm');

    const [problem] = await db
      .select({ id: problems.id })
      .from(problems)
      .where(
        sql`not exists (select 1 from ${designBoards} where ${designBoards.problemId} = ${problems.id})`,
      )
      .orderBy(problems.id)
      .limit(1);
    const [rawBefore] = await db
      .select({ scene: designBoards.scene })
      .from(designBoards)
      .where(eq(designBoards.problemId, problem.id));
    expect(rawBefore).toBeUndefined();
    const attemptIds: number[] = [];

    try {
      await saveDesignBoard(problem.id, { type: 'excalidraw', version: 2, elements: [] });
      expect(await snapshotBoardForAttempt(problem.id)).toBeNull();

      const scene = {
        type: 'excalidraw',
        version: 2,
        source: 'leetanki',
        elements: [{ id: 't1', type: 'rectangle' }],
      };
      await saveDesignBoard(problem.id, scene);
      expect(await snapshotBoardForAttempt(problem.id)).toEqual(scene);

      const [withScene] = await db
        .insert(attempts)
        .values({ problemId: problem.id, studyDate: '2026-01-01', outcome: 'independent', scene })
        .returning({ id: attempts.id });
      attemptIds.push(withScene.id);
      expect(await getAttemptScene(withScene.id)).toEqual(scene);

      const [bare] = await db
        .insert(attempts)
        .values({ problemId: problem.id, studyDate: '2026-01-01', outcome: 'independent' })
        .returning({ id: attempts.id });
      attemptIds.push(bare.id);
      expect(await getAttemptScene(bare.id)).toBeNull();
    } finally {
      for (const id of attemptIds) await db.delete(attempts).where(eq(attempts.id, id));
      await db.delete(designBoards).where(eq(designBoards.problemId, problem.id));
    }
  });
});
