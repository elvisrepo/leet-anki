import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('AI insights durable workflow in an isolated database', () => {
  it('deduplicates work, protects quota, validates images/evidence, persists results, cancels, and safely round-trips backups', async () => {
    const previousKey = process.env.GEMINI_API_KEY, previousLimit = process.env.GEMINI_INSIGHTS_DAILY_LIMIT;
    process.env.GEMINI_API_KEY = 'fake-test-key-never-sent'; process.env.GEMINI_INSIGHTS_DAILY_LIMIT = '5';
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, attempts, attemptInsights, attemptInsightArtifacts, insightDailyUsage } = await import('../lib/db/schema');
    const { getInsightSource, enqueueInsight, getInsight, cancelOrDeleteInsight, claimInsight, decodeInsightImages } = await import('../lib/ai-insights/queries');
    const { processNextInsight } = await import('../lib/ai-insights/worker');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    const { eq, sql } = await import('drizzle-orm');
    try {
      const [topic] = await db.insert(topics).values({ slug: 'ai-test', name: 'AI test', sortOrder: 99 }).returning();
      const [problem] = await db.insert(problems).values({ slug: 'ai-review-test', title: 'Duplicates', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/contains-duplicate/', description: '<p>Check for duplicates.</p>' }).returning();
      const code = '# O(n) expected time\ndef solve(nums):\n    return len(nums) != len(set(nums))';
      const scene = { elements: [{ id: 'label', type: 'text', text: 'Set approach, O(n) space' }], files: {} };
      const [attempt] = await db.insert(attempts).values({ problemId: problem.id, studyDate: '2026-10-24', outcome: 'independent', code, scene, durationSeconds: 120 }).returning();
      const source = await getInsightSource(attempt.id);
      const bytes = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#ffffff' } }).png().toBuffer();
      const images = [{ id: 'sketch-1', base64: bytes.toString('base64') }];
      const request = { sourceHash: source.input.sourceHash, images, codeOnly: false };
      await expect(enqueueInsight(attempt.id, { ...request, sourceHash: 'f'.repeat(64) })).rejects.toThrow('source changed');
      await expect(decodeInsightImages([{ id: 'sketch-1', base64: Buffer.from('invalid').toString('base64') }])).rejects.toThrow('PNG');
      const pair = await Promise.all(Array.from({ length: 6 }, () => enqueueInsight(attempt.id, request)));
      expect(new Set(pair.map((review) => review.id)).size).toBe(1);
      expect((await enqueueInsight(attempt.id, { ...request, generation: randomUUID() })).id).toBe(pair[0].id);
      const result = { summary: 'Saved solution review.', strengths: ['Clear code.'], findings: [{ category: 'complexity' as const, priority: 'low' as const, observation: 'Expected time.', reasoning: 'Hash table operations.', suggestedAction: 'State assumptions.', evidence: [{ startLine: 1, endLine: 3, elementIds: ['label'], cropId: 'sketch-1' }] }], complexity: { claimedTime: 'O(n)', claimedSpace: 'O(n)', assessedTime: 'O(n) expected', assessedSpace: 'O(n)', reasoning: 'Set memory.' }, nextActions: ['Explain assumptions.'], limitations: ['No tests executed.'] };
      const provider = vi.fn(async () => ({ result, usage: { totalTokens: 123 } }));
      expect(await processNextInsight(provider)).toBe(true); expect(provider).toHaveBeenCalledTimes(1);
      expect(provider.mock.calls[0]).toBeDefined();
      const detail = (await getInsight(pair[0].id))!; expect(detail.status).toBe('succeeded'); expect(detail.input.code).toBe(code); expect(detail.imageIds).toEqual(['sketch-1']);
      expect((await enqueueInsight(attempt.id, request)).id).toBe(pair[0].id);
      const again = await enqueueInsight(attempt.id, { ...request, generation: randomUUID() });
      expect(await claimInsight()).toBeNull(); // Global minute spacing, even across workers.
      await cancelOrDeleteInsight(again.id); expect((await getInsight(again.id))?.status).toBe('cancelled');
      await db.update(insightDailyUsage).set({ lastRequestedAt: new Date(0) });
      const queued = await enqueueInsight(attempt.id, { ...request, generation: randomUUID() });
      const claims = await Promise.all([claimInsight(), claimInsight()]); expect(claims.filter(Boolean)).toHaveLength(1);
      await cancelOrDeleteInsight(queued.id);
      await db.update(insightDailyUsage).set({ lastRequestedAt: new Date(0) });
      const interrupted = await enqueueInsight(attempt.id, { ...request, generation: randomUUID() });
      await claimInsight();
      await db.update(attemptInsights).set({ leaseUntil: new Date(0) }).where(eq(attemptInsights.id, interrupted.id));
      await claimInsight(); expect((await getInsight(interrupted.id))?.status).toBe('failed');
      await db.update(insightDailyUsage).set({ lastRequestedAt: new Date(0) });
      const failure = await enqueueInsight(attempt.id, { ...request, generation: randomUUID() });
      const badProvider = vi.fn(async () => { throw { status: 429, message: 'fake-test-key-never-sent' }; });
      await processNextInsight(badProvider); expect(badProvider).toHaveBeenCalledTimes(1);
      expect((await getInsight(failure.id))?.error).toContain('quota'); expect((await getInsight(failure.id))?.error).not.toContain('fake-test');
      const [budget] = await db.select().from(insightDailyUsage); expect(budget.requests).toBe(4);
      const pending = await enqueueInsight(attempt.id, { ...request, generation: randomUUID() });
      const exported = await getExportPayload(); expect(validateExport(JSON.parse(JSON.stringify(exported))).ok).toBe(true);
      const nested = exported.attempts.find((row) => row.problemSlug === problem.slug)!;
      expect(nested.insights?.find((review) => review.id === pair[0].id)?.images[0].base64).toBe(bytes.toString('base64'));
      await applyImportPayload(exported);
      const restored = (await db.select().from(attemptInsights).where(eq(attemptInsights.id, pair[0].id)))[0];
      expect(restored.attemptId).not.toBe(attempt.id); expect(restored.status).toBe('succeeded');
      expect((await getInsight(pending.id))?.status).toBe('failed'); expect((await getInsight(pending.id))?.error).toContain('restore');
      expect((await db.select().from(insightDailyUsage))[0].requests).toBe(4);
      const old = { ...exported, attempts: exported.attempts.map((row) => { const copy = { ...row }; delete copy.insights; return copy; }) };
      await applyImportPayload(old); expect(await db.select().from(attemptInsights)).toEqual([]); expect(await db.select().from(attemptInsightArtifacts)).toEqual([]);
      const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(attempts); expect(count.n).toBeGreaterThan(0);
    } finally {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
      if (previousLimit === undefined) delete process.env.GEMINI_INSIGHTS_DAILY_LIMIT; else process.env.GEMINI_INSIGHTS_DAILY_LIMIT = previousLimit;
      await closeDb();
    }
  });
});
