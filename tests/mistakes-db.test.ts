import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Mistakes and follow-up practice in an isolated database', () => {
  it('validates links, retains edits and resolution, and round-trips backup attempt identities', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, attempts, knowledgeNotes, learningMistakes } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const { saveMistake, loadMistakes, resolveMistake, removeMistake, findMistakeNotes } = await import('../app/mistakes/actions');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    try {
      const [topic] = await db.insert(topics).values({ slug: 'mistake-tests', name: 'Mistake tests', sortOrder: 999 }).returning();
      const [a, b] = await db.insert(problems).values([
        { slug: 'mistake-a', title: 'Example A', topicId: topic.id, difficulty: 'easy', leetcodeUrl: 'https://leetcode.com/problems/mistake-a/', orderInTopic: 1 },
        { slug: 'mistake-b', title: 'Example B', topicId: topic.id, difficulty: 'medium', leetcodeUrl: 'https://leetcode.com/problems/mistake-b/', orderInTopic: 2 },
      ]).returning();
      const [attempt] = await db.insert(attempts).values({ problemId: a.id, studyDate: '2026-10-27', outcome: 'hints' }).returning();
      const noteId = crypto.randomUUID(); await db.insert(knowledgeNotes).values({ id: noteId, title: 'Array edge cases' });
      const entry = { id: crypto.randomUUID(), problemId: a.id, attemptId: attempt.id, category: 'edge_case' as const, description: 'Forgot the empty input', followUp: 'Enumerate boundary cases before coding', noteId, practiceProblemId: b.id, source: 'manual' as const };
      expect((await saveMistake(entry)).ok).toBe(true);
      expect((await saveMistake(entry)).ok).toBe(true);
      expect(await loadMistakes({ attemptId: attempt.id })).toHaveLength(1);
      expect((await loadMistakes({ problemId: b.id }))[0]).toMatchObject({ description: entry.description, noteTitle: 'Array edge cases', practiceTitle: 'Example B' });
      expect(await findMistakeNotes('edge')).toHaveLength(1);
      expect((await saveMistake({ ...entry, id: crypto.randomUUID(), problemId: b.id })).ok).toBe(false);
      expect((await saveMistake({ ...entry, followUp: ' ' })).ok).toBe(false);
      expect((await saveMistake({ ...entry, noteId: 'missing-note' })).ok).toBe(false);
      expect((await saveMistake({ ...entry, followUp: 'Test empty, singleton, and repeated values' })).ok).toBe(true);
      expect((await resolveMistake(entry.id, true)).ok).toBe(true);
      expect(await loadMistakes({ openOnly: true })).toHaveLength(0);
      expect((await resolveMistake(entry.id, false)).ok).toBe(true);
      expect(await loadMistakes({ openOnly: true })).toHaveLength(1);
      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      expect(validateExport(backup)).toMatchObject({ ok: true });
      expect(backup.mistakes).toHaveLength(1);
      await applyImportPayload(backup);
      const [restored] = await loadMistakes();
      expect(restored.id).toBe(entry.id); expect(restored.attemptId).not.toBe(attempt.id);
      expect(restored.noteId).toBe(noteId); expect(restored.practiceProblemId).toBe(b.id);
      const [restoredAttempt] = await db.select().from(attempts).where(eq(attempts.id, restored.attemptId!));
      expect(restoredAttempt.problemId).toBe(a.id);
      await db.delete(attempts).where(eq(attempts.id, restored.attemptId!));
      expect((await loadMistakes())[0].attemptId).toBeNull();
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, noteId));
      expect((await loadMistakes())[0].noteId).toBeNull();
      expect((await removeMistake(entry.id)).ok).toBe(true);
      expect(await db.select().from(learningMistakes)).toHaveLength(0);
    } finally { await closeDb(); }
  });
});
