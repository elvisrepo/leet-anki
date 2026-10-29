import { asc, eq, sql } from 'drizzle-orm';
import { db } from './db/client';
import { journalEntries } from './db/schema';
import { todayInTz } from './dates';
import { flushKnowledgeIndex } from './knowledge-index';
import { getSettings } from './queries';

/** One automatic entry per local day. Existing entries (including Trash) count. */
export async function ensureDailyJournal(now = new Date()) {
  const settings = await getSettings();
  const today = todayInTz(settings.timezone, now);
  const result = await db.transaction(async (tx) => {
    // Serialize workers/browser tabs across processes, without restricting manual entries.
    await tx.execute(sql`select pg_advisory_xact_lock(1751356018, ${Number(today.replaceAll('-', ''))})`);
    const [existing] = await tx.select({ id: journalEntries.id, deletedAt: journalEntries.deletedAt })
      .from(journalEntries).where(eq(journalEntries.entryDate, today))
      .orderBy(sql`${journalEntries.deletedAt} asc nulls first`, asc(journalEntries.id)).limit(1);
    if (existing) return { id: existing.deletedAt ? null : existing.id, created: false, today };
    const [entry] = await tx.insert(journalEntries).values({
      entryDate: today, title: `Daily journal · ${today}`, blocks: [],
    }).returning({ id: journalEntries.id });
    return { id: entry.id, created: true, today };
  });
  if (result.created) await flushKnowledgeIndex();
  return result;
}
