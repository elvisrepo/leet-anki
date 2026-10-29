import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('automatic daily journal', () => {
  it('creates once across concurrent requests, follows timezone midnight, preserves edits and respects Trash', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { journalEntries, settings } = await import('../lib/db/schema');
    const { ensureDailyJournal } = await import('../lib/daily-journal');
    const { createJournalEntry, getJournalEntry, saveJournalEntry, trashJournalEntry, listJournalEntries } = await import('../lib/queries');
    const { eq, inArray } = await import('drizzle-orm');
    const beforeSettings = await db.select().from(settings).where(eq(settings.id, 1));
    const dates = ['2041-01-01', '2041-01-02', '2041-01-03'];
    try {
      await db.insert(settings).values({ id: 1, timezone: 'America/Los_Angeles' }).onConflictDoUpdate({ target: settings.id, set: { timezone: 'America/Los_Angeles' } });
      const results = await Promise.all(Array.from({ length: 8 }, () => ensureDailyJournal(new Date('2041-01-02T07:59:00Z'))));
      expect(results.every((result) => result.today === '2041-01-01')).toBe(true);
      expect(results.filter((result) => result.created)).toHaveLength(1);
      expect(new Set(results.map((result) => result.id)).size).toBe(1);
      const id = results[0].id!;
      expect(await getJournalEntry(id)).toMatchObject({ title: 'Daily journal · 2041-01-01', entryDate: '2041-01-01', blocks: [] });
      expect(await listJournalEntries(id)).toHaveLength(1);
      await saveJournalEntry(id, { title: 'My blog today', blocks: [{ id: 'body', type: 'text', text: 'Do not overwrite my writing.' }] });
      const edited = await getJournalEntry(id);
      expect(await ensureDailyJournal(new Date('2041-01-02T07:59:30Z'))).toMatchObject({ id, created: false });
      expect(await getJournalEntry(id)).toEqual(edited);
      const tomorrow = await ensureDailyJournal(new Date('2041-01-02T08:00:00Z'));
      expect(tomorrow).toMatchObject({ today: '2041-01-02', created: true });
      expect(tomorrow.id).not.toBe(id);
      const entry = (await getJournalEntry(tomorrow.id!))!;
      await trashJournalEntry(entry.id, entry.version!);
      expect(await ensureDailyJournal(new Date('2041-01-02T09:00:00Z'))).toMatchObject({ id: null, created: false });
      const existingId = await createJournalEntry({ entryDate: '2041-01-03', title: 'Existing entry', blocks: [] });
      expect(await ensureDailyJournal(new Date('2041-01-03T12:00:00Z'))).toMatchObject({ id: existingId, created: false });
      await createJournalEntry({ entryDate: '2041-01-03', title: 'Extra manual entry', blocks: [] });
      expect(await ensureDailyJournal(new Date('2041-01-03T13:00:00Z'))).toMatchObject({ id: existingId, created: false });
      expect((await db.select().from(journalEntries).where(inArray(journalEntries.entryDate, dates))).length).toBe(4);
    } finally {
      await db.delete(journalEntries).where(inArray(journalEntries.entryDate, dates));
      await db.delete(settings).where(eq(settings.id, 1));
      if (beforeSettings.length) await db.insert(settings).values(beforeSettings);
      await closeDb();
    }
  });
});
