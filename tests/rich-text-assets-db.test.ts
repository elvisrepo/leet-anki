import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('keeps inline images during cleanup and remaps them across portable backup restore', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { journalAssets, journalEntries, knowledgeNotes, problemSolutionNotes, studyUnits, studyResources, topics, problems } = await import('../lib/db/schema');
  const { createJournalAsset, getJournalAsset, deleteOrphanJournalAssets, getExportPayload, applyImportPayload } = await import('../lib/queries');
  const { createStudyResource } = await import('../lib/study-queries');
  const { validateExport } = await import('../lib/backup');
  const { newTextBlock } = await import('../lib/journal');
  const { eq, inArray, sql } = await import('drizzle-orm');
  let topicId: number | undefined, entryId: number | undefined;
  const assetIds: number[] = [];
  const noteId = crypto.randomUUID(); let studyId: string | undefined;
  try {
    const asset = await createJournalAsset('image/png', Buffer.from([1, 2, 3])); assetIds.push(asset);
    const orphan = await createJournalAsset('image/png', Buffer.from([4])); assetIds.push(orphan);
    await db.update(journalAssets).set({ createdAt: sql`now() - interval '25 hours'` }).where(inArray(journalAssets.id, assetIds));
    const blocks = [newTextBlock(`Before ![figure](/api/assets/${asset}) after`)];
    const [topic] = await db.insert(topics).values({ slug: noteId, name: 'Rich images', sortOrder: 99 }).returning(); topicId = topic.id;
    const [problem] = await db.insert(problems).values({ slug: noteId, title: 'Rich images', difficulty: 'easy', topicId, orderInTopic: 1, leetcodeUrl: 'https://example.com' }).returning();
    const [entry] = await db.insert(journalEntries).values({ entryDate: '2026-10-31', blocks }).returning(); entryId = entry.id;
    await db.insert(knowledgeNotes).values({ id: noteId, title: 'Rich images', blocks });
    await db.insert(problemSolutionNotes).values({ problemId: problem.id, blocks });
    const study = await createStudyResource({ title: 'Rich images', kind: 'external', sourceUrl: 'https://example.com' }); studyId = study.id;
    await db.update(studyUnits).set({ blocks }).where(eq(studyUnits.id, study.unitId));
    expect(await deleteOrphanJournalAssets()).toBe(1);
    expect(await getJournalAsset(asset)).not.toBeNull(); expect(await getJournalAsset(orphan)).toBeNull();
    const backup = await getExportPayload(); expect(validateExport(backup).ok).toBe(true);
    const broken = structuredClone(backup); delete broken.journalAssets![String(asset)]; expect(validateExport(broken).ok).toBe(false);
    await applyImportPayload(backup);
    const restored = await getExportPayload();
    const rows = [restored.journalEntries!.find(row => row.id === entryId)!, restored.knowledgeNotes!.find(row => row.id === noteId)!, restored.solutionNotes!.find(row => row.problemSlug === noteId)!, restored.study!.units.find(row => row.id === study.unitId)!];
    for (const row of rows) {
      const text = row.blocks[0].type === 'text' ? row.blocks[0].text : '';
      const mapped = Number(text.match(/\/api\/assets\/(\d+)/)![1]); assetIds.push(mapped);
      expect(mapped).not.toBe(asset); expect((await getJournalAsset(mapped))?.bytes).toEqual(Buffer.from([1, 2, 3]));
    }
  } finally {
    if (entryId) await db.delete(journalEntries).where(eq(journalEntries.id, entryId));
    await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, noteId));
    if (studyId) await db.delete(studyResources).where(eq(studyResources.id, studyId));
    if (topicId) { await db.delete(problems).where(eq(problems.topicId, topicId)); await db.delete(topics).where(eq(topics.id, topicId)); }
    await db.delete(journalAssets).where(inArray(journalAssets.id, assetIds)); await closeDb();
  }
}, 30000);
