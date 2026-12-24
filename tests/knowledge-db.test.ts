import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('knowledge integration in an isolated database', () => {
  it('shares links across documents, keeps images, and round-trips stable identities and folders', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { journalAssets, knowledgeNotes, knowledgeFolders, journalEntries, topics, problems, problemSolutionNotes } = await import('../lib/db/schema');
    const { getKnowledgeDocuments, canonicalizeDocumentBlocks, getKnowledgeNote, pinWikiReferences, getPinnedKnowledgeNoteIds, setKnowledgeNotePinned } = await import('../lib/knowledge-queries');
    const { createJournalAsset, getJournalAsset, deleteOrphanJournalAssets, getExportPayload, applyImportPayload, getJournalEntry } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    const { eq } = await import('drizzle-orm');
    try {
      const [topic] = await db.insert(topics).values({ slug: 'knowledge-test', name: 'Knowledge test', sortOrder: 1 }).returning();
      const [problem] = await db.insert(problems).values({ slug: 'two-sum', title: 'Two Sum', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, patternTags: ['hash-map'], leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
      const assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
      await db.insert(knowledgeFolders).values({ path: 'Algorithms/Patterns' });
      await db.insert(knowledgeNotes).values([{ id: 'target', title: 'Hash Map', folder: 'Algorithms/Patterns', tags: ['hash-map'] }, { id: 'source', title: 'Source', blocks: [{ id: 'image', type: 'image', assetId }] }]);
      const normalized = await canonicalizeDocumentBlocks([{ id: 'text', type: 'text', text: '[[Hash Map]]' }]);
      expect(normalized).toEqual([{ id: 'text', type: 'text', text: '[Hash Map](</notes/target>)' }]);
      const [journal] = await db.insert(journalEntries).values({ entryDate: '2026-10-23', title: 'Journal reference', blocks: normalized }).returning();
      await db.insert(problemSolutionNotes).values({ problemId: problem.id, blocks: normalized });
      await db.insert(knowledgeNotes).values({ id: 'raw-source', title: 'Previously unresolved source', blocks: [{ id: 'raw', type: 'text', text: '[[Hash Map]]' }] });
      await pinWikiReferences();
      expect((await getKnowledgeNote('raw-source'))?.blocks).toEqual(normalized.map((block) => ({ ...block, id: 'raw' })));
      await db.update(knowledgeNotes).set({ title: 'Dictionary' }).where(eq(knowledgeNotes.id, 'target'));
      let documents = await getKnowledgeDocuments();
      expect(documents.filter((doc) => doc.outgoing.includes('note:target')).map((doc) => doc.kind).sort()).toEqual(['journal', 'note', 'solution']);
      const { knowledgeSnapshot: pinSnapshot } = await import('../lib/knowledge-index');
      const beforePin = await pinSnapshot();
      const originalDate = (await getKnowledgeNote('source'))!.updatedAt;
      await setKnowledgeNotePinned('source', true);
      await setKnowledgeNotePinned('source', true);
      expect(await getPinnedKnowledgeNoteIds()).toEqual(['source']);
      expect((await getKnowledgeNote('source'))!.updatedAt).toBe(originalDate);
      expect((await pinSnapshot(beforePin.cursor)).documents).toEqual([]);
      await setKnowledgeNotePinned('source', false);
      expect(await getPinnedKnowledgeNoteIds()).toEqual([]);
      await setKnowledgeNotePinned('source', true);
      await db.insert(knowledgeNotes).values({ id: 'pin-delete-test', title: 'Temporary pin' });
      await setKnowledgeNotePinned('pin-delete-test', true);
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, 'pin-delete-test'));
      expect(await getPinnedKnowledgeNoteIds()).toEqual(['source']);
      await expect(setKnowledgeNotePinned('pin-delete-test', true)).rejects.toThrow();
      await deleteOrphanJournalAssets();
      expect(await getJournalAsset(assetId)).not.toBeNull();
      const backup = await getExportPayload();
      expect(validateExport(backup).ok).toBe(true);
      expect(backup.knowledgeNotes?.find((note) => note.id === 'source')?.pinned).toBe(true);
      expect(backup.journalEntries?.[0].id).toBe(journal.id);
      expect(backup.knowledgeNotes?.find((note) => note.id === 'source')?.blocks).toEqual([{ id: 'image', type: 'image', assetId }]);
      // Without the stored image, the restore must add it and rewrite references to its new ID.
      await db.delete(journalAssets).where(eq(journalAssets.id, assetId));
      const result = await applyImportPayload(backup);
      expect(result.knowledgeNotes).toBe(3);
      expect(await getPinnedKnowledgeNoteIds()).toEqual(['source']);
      expect((await getKnowledgeNote('target'))?.title).toBe('Dictionary');
      expect((await getJournalEntry(journal.id))?.blocks).toEqual(normalized);
      const image = (await getKnowledgeNote('source'))!.blocks[0];
      expect(image.type).toBe('image');
      if (image.type === 'image') {
        expect(image.assetId).not.toBe(assetId);
        expect((await getJournalAsset(image.assetId))?.bytes).toEqual(Buffer.from([1, 2, 3]));
      }
      const exportedAgain = await getExportPayload();
      expect(exportedAgain.knowledgeFolders).toEqual(['Algorithms/Patterns']);
      const older = { ...exportedAgain, knowledgeNotes: undefined, knowledgeFolders: undefined };
      const beforeOlderImport = await getKnowledgeNote('source');
      await applyImportPayload(older);
      expect((await getKnowledgeNote('source'))?.blocks).toEqual(beforeOlderImport?.blocks);
      expect(await getKnowledgeNote('source')).not.toBeNull();
      expect(await getPinnedKnowledgeNoteIds()).toEqual(['source']);
      if (image.type === 'image') expect(await getJournalAsset(image.assetId)).not.toBeNull();
      documents = await getKnowledgeDocuments();
      expect(documents.find((doc) => doc.id === `solution:${problem.id}`)?.outgoing).not.toContain(`problem:${problem.id}`);
      expect(documents.find((doc) => doc.id === `solution:${problem.id}`)?.tags).toEqual(['hash-map']);
      expect(documents.filter((doc) => doc.outgoing.includes('note:target'))).toHaveLength(3);
      const { knowledgeSnapshot, flushKnowledgeIndex, searchKnowledge } = await import('../lib/knowledge-index');
      const { knowledgeDocumentIndex } = await import('../lib/db/schema');
      const initial = await knowledgeSnapshot();
      expect(initial.reset).toBe(true);
      expect(initial.documents.every((doc) => doc.searchText === '')).toBe(true);
      expect((await knowledgeSnapshot(initial.cursor)).documents).toEqual([]);
      const [untouched] = await db.select().from(knowledgeDocumentIndex).where(eq(knowledgeDocumentIndex.id, 'note:target'));
      await db.update(knowledgeNotes).set({ blocks: [{ id: 'search', type: 'text', text: 'UniqueNeedle 100% a_b [[Future target]]' }] }).where(eq(knowledgeNotes.id, 'source'));
      await flushKnowledgeIndex();
      const edit = await knowledgeSnapshot(initial.cursor);
      expect(edit.reset).toBe(false);
      expect(edit.documents.map((doc) => doc.id)).toEqual(['note:source']);
      expect(edit.documents[0].unresolved).toEqual(['Future target']);
      const [after] = await db.select().from(knowledgeDocumentIndex).where(eq(knowledgeDocumentIndex.id, 'note:target'));
      expect(after.revision).toBe(untouched.revision);
      expect(await searchKnowledge('uniqueneedle')).toEqual(['note:source']);
      expect(await searchKnowledge('100%')).toEqual(['note:source']);
      expect(await searchKnowledge('a_b')).toEqual(['note:source']);
      expect(await searchKnowledge('100_')).toEqual([]);
      // A queued write with identical values publishes no revision.
      await db.update(knowledgeNotes).set({ title: 'Source' }).where(eq(knowledgeNotes.id, 'source'));
      expect((await knowledgeSnapshot(edit.cursor)).cursor).toBe(edit.cursor);
      await db.insert(knowledgeNotes).values({ id: 'future', title: 'Future target' });
      const created = await knowledgeSnapshot(edit.cursor);
      expect(created.documents.map((doc) => doc.id).sort()).toEqual(['note:future', 'note:source']);
      expect(created.documents.find((doc) => doc.id === 'note:source')?.outgoing).toEqual(['note:future']);
      // Re-resolve references to duplicate titles without touching the original source body.
      await db.insert(knowledgeNotes).values({ id: 'duplicate', title: 'Future target' });
      const ambiguous = await knowledgeSnapshot(created.cursor);
      expect(ambiguous.documents.find((doc) => doc.id === 'note:source')?.unresolved).toEqual(['Future target']);
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, 'duplicate'));
      const unambiguous = await knowledgeSnapshot(ambiguous.cursor);
      expect(unambiguous.removed).toEqual(['note:duplicate']);
      expect(unambiguous.documents.find((doc) => doc.id === 'note:source')?.outgoing).toEqual(['note:future']);
      await pinWikiReferences(['Future target']);
      expect((await getKnowledgeNote('source'))?.blocks[0]).toMatchObject({ text: 'UniqueNeedle 100% a_b [Future target](</notes/future>)' });
      const pinned = await knowledgeSnapshot();
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, 'future'));
      const deleted = await knowledgeSnapshot(pinned.cursor);
      expect(deleted.removed).toEqual(['note:future']);
      expect(deleted.documents.find((doc) => doc.id === 'note:source')?.unresolved).toEqual(['/notes/future']);
      expect(await searchKnowledge('Future target')).toEqual(['note:source']);
      await db.update(problems).set({ patternTags: ['updated-pattern'] }).where(eq(problems.id, problem.id));
      const tagged = await knowledgeSnapshot(deleted.cursor);
      expect(tagged.documents.map((doc) => doc.id).sort()).toEqual([`problem:${problem.id}`, `solution:${problem.id}`].sort());
      expect(tagged.documents.every((doc) => doc.tags.includes('updated-pattern'))).toBe(true);
      expect((await knowledgeSnapshot('invalid')).reset).toBe(true);
      expect((await knowledgeSnapshot(initial.cursor.split('.')[0] + '.999999999')).reset).toBe(true);
      // Overlapping flushes are serialized; both committed changes reach the delta.
      await Promise.all([
        db.update(knowledgeNotes).set({ title: 'Concurrent source' }).where(eq(knowledgeNotes.id, 'source')).then(() => flushKnowledgeIndex()),
        db.update(knowledgeNotes).set({ title: 'Concurrent target' }).where(eq(knowledgeNotes.id, 'target')).then(() => flushKnowledgeIndex()),
      ]);
      expect((await knowledgeSnapshot(tagged.cursor)).documents.map((doc) => doc.id).sort()).toEqual(['note:source', 'note:target']);
      // Embedded drawing files must survive every source table and a JSON backup restore.
      const { readDrawingScene } = await import('../lib/excalidraw-scene');
      const { saveDesignBoard, snapshotBoardForAttempt, saveSolutionNotes, getSolutionNotes, saveJournalEntry, getAttemptScene } = await import('../lib/queries');
      const { attempts } = await import('../lib/db/schema');
      const scene = readDrawingScene({ elements: [{ id: 'picture', type: 'image', fileId: 'png-file', isDeleted: false }], files: {
        'png-file': { id: 'png-file', mimeType: 'image/png', dataURL: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', created: 1 },
      } });
      const drawing = { id: 'drawing', type: 'board' as const, scene };
      await db.update(knowledgeNotes).set({ blocks: [drawing] }).where(eq(knowledgeNotes.id, 'source'));
      await saveJournalEntry(journal.id, { title: 'Drawing journal', blocks: [drawing] });
      await saveSolutionNotes(problem.id, [drawing]);
      await saveDesignBoard(problem.id, scene);
      const [attempt] = await db.insert(attempts).values({ problemId: problem.id, outcome: 'independent', studyDate: '2026-10-24', scene }).returning({ id: attempts.id });
      const { organizeJournalEntry, listJournalEntries } = await import('../lib/queries');
      expect(await organizeJournalEntry(journal.id, { tags: ['#Hash-Map', 'reflection', 'hash-map'], pinned: true })).toBe(true);
      expect((await getJournalEntry(journal.id))?.tags).toEqual(['hash-map', 'reflection']);
      const summaries = await listJournalEntries();
      expect(summaries.find((item) => item.id === journal.id)).toMatchObject({ tags: ['hash-map', 'reflection'], pinned: true, preview: 'Drawing', blockCount: 1 });
      expect(JSON.stringify(summaries)).not.toContain('data:image');
      expect((await knowledgeSnapshot()).documents.find((doc) => doc.id === `journal:${journal.id}`)?.tags).toEqual(['hash-map', 'reflection']);
      const imageBackup = JSON.parse(JSON.stringify(await getExportPayload()));
      const validatedImageBackup = validateExport(imageBackup);
      expect(validatedImageBackup.ok).toBe(true);
      if (!validatedImageBackup.ok) throw new Error('Drawing backup validation failed');
      await applyImportPayload(validatedImageBackup.payload);
      expect((await getKnowledgeNote('source'))?.blocks).toEqual([drawing]);
      expect((await getJournalEntry(journal.id))?.blocks).toEqual([drawing]);
      expect(await getJournalEntry(journal.id)).toMatchObject({ tags: ['hash-map', 'reflection'], pinned: true });
      expect(await getSolutionNotes(problem.id)).toEqual([drawing]);
      expect(await snapshotBoardForAttempt(problem.id)).toEqual(scene);
      // Import allocates attempt IDs again; the full image payload is preserved.
      const exportedImageBackup = await getExportPayload();
      expect(exportedImageBackup.attempts.find((row) => row.scene)?.scene).toEqual(scene);
      expect(attempt.id).toBeGreaterThan(0);
      const [restoredAttempt] = await db.select({ id: attempts.id }).from(attempts).where(eq(attempts.problemId, problem.id));
      expect(await getAttemptScene(restoredAttempt.id)).toEqual(scene);
      const legacyJournalBackup = { ...exportedImageBackup, journalEntries: exportedImageBackup.journalEntries?.map((entry) => ({ ...entry, tags: undefined, pinned: undefined })) };
      expect(validateExport(legacyJournalBackup).ok).toBe(true);
      await applyImportPayload(legacyJournalBackup);
      expect(await getJournalEntry(journal.id)).toMatchObject({ tags: [], pinned: false });
      const titledAssetId = await createJournalAsset('image/png', Buffer.from([4, 5, 6]));
      const titledBlocks = [
        { id: 'title-text', type: 'text' as const, title: 'Learning notes', text: '# Approach' },
        { id: 'title-board', type: 'board' as const, title: 'Architecture diagram', scene },
        { id: 'title-code', type: 'code' as const, title: 'Implementation', language: 'python', code: 'print(1)' },
        { id: 'title-image', type: 'image' as const, title: 'Example screenshot', assetId: titledAssetId },
        { id: 'title-video', type: 'embed' as const, title: 'Explanation', url: 'https://youtu.be/abcdefghijk' },
        { id: 'title-problem', type: 'problem' as const, title: 'Practice exercise', problemId: problem.id },
      ];
      expect(await saveJournalEntry(journal.id, { title: 'Contents titles', blocks: titledBlocks })).toBe(true);
      expect((await getJournalEntry(journal.id))?.blocks).toEqual(titledBlocks);
      expect(await searchKnowledge('Architecture diagram')).toContain(`journal:${journal.id}`);
      const titledBackup = JSON.parse(JSON.stringify(await getExportPayload()));
      expect(validateExport(titledBackup).ok).toBe(true);
      await applyImportPayload(titledBackup);
      const restoredBlocks = (await getJournalEntry(journal.id))!.blocks;
      expect(restoredBlocks.map((block) => block.title)).toEqual(titledBlocks.map((block) => block.title));
      expect(restoredBlocks.find((block) => block.type === 'board')).toMatchObject({ scene });


    } finally { await closeDb(); }
  });
});
