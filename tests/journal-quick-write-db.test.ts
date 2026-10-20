import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);
const TEST_DATE = '2020-01-01';

describe.skipIf(!hasDb)('journal quick-write', () => {
  it('creates the entry, appends to it, then targets the newest entry of the day', async () => {
    const { db } = await import('../lib/db/client');
    const { journalEntries } = await import('../lib/db/schema');
    const {
      appendQuickJournalText,
      createJournalEntry,
      getJournalEntry,
      getJournalEntryByDate,
    } = await import('../lib/queries');
    const { inArray } = await import('drizzle-orm');

    const createdIds: number[] = [];

    try {
      expect(await getJournalEntryByDate(TEST_DATE)).toBeNull();

      const first = await appendQuickJournalText(TEST_DATE, 'first note');
      expect(first?.created).toBe(true);
      createdIds.push(first!.id);
      const created = await getJournalEntry(first!.id);
      expect(created?.entryDate).toBe(TEST_DATE);
      expect(created?.blocks).toHaveLength(1);
      expect((created?.blocks[0] as { type: string; text: string }).text).toBe('first note');

      const second = await appendQuickJournalText(TEST_DATE, 'second note');
      expect(second).toMatchObject({ id: first!.id, created: false });
      const appended = await getJournalEntry(first!.id);
      expect(appended?.blocks).toHaveLength(2);

      const newerId = await createJournalEntry({ entryDate: TEST_DATE, title: 'newer', blocks: [] });
      createdIds.push(newerId);
      expect((await getJournalEntryByDate(TEST_DATE))?.id).toBe(newerId);

      const third = await appendQuickJournalText(TEST_DATE, 'third note');
      expect(third).toMatchObject({ id: newerId, created: false });
      expect((await getJournalEntry(newerId))?.blocks).toHaveLength(1);
    } finally {
      if (createdIds.length > 0) {
        await db.delete(journalEntries).where(inArray(journalEntries.id, createdIds));
      }
    }
  });
});
