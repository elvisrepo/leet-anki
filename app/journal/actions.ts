'use server';
import { organizeJournalEntry } from '@/lib/queries';
import { normalizeTags } from '@/lib/knowledge';
import { requireAppAccess } from '@/lib/require-app-access';
export async function organizeEntry(id: number, input: { tags?: string[]; pinned?: boolean }): Promise<{ ok: true; tags?: string[]; pinned?: boolean } | { ok: false; error: string }> {
  await requireAppAccess();
  if (!Number.isSafeInteger(id) || id <= 0 || !input || typeof input !== 'object'
    || (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string')))
    || (input.pinned !== undefined && typeof input.pinned !== 'boolean')
    || (input.tags === undefined && input.pinned === undefined)) return { ok: false, error: 'Invalid journal metadata.' };
  try {
    const patch = { ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}), ...(input.pinned !== undefined ? { pinned: input.pinned } : {}) };
    if (!await organizeJournalEntry(id, patch)) return { ok: false, error: 'Entry no longer exists.' };
    return { ok: true, ...patch };
  } catch { return { ok: false, error: 'Could not update this entry. Try again.' }; }
}

/** Also used when Journal is opened without the supervised background worker. */
export async function prepareDailyJournal() {
  await requireAppAccess();
  try {
    const { ensureDailyJournal } = await import('@/lib/daily-journal');
    const { listJournalEntries } = await import('@/lib/queries');
    const result = await ensureDailyJournal();
    const entry = result.id ? (await listJournalEntries(result.id))[0] ?? null : null;
    return { ok: true as const, today: result.today, entry };
  } catch { return { ok: false as const, error: 'Could not prepare today’s journal. Try again.' }; }
}
