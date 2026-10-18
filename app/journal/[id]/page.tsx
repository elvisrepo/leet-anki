import { notFound } from 'next/navigation';
import { JournalEditor } from '@/components/journal-editor';
import { getJournalEntry } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export default async function JournalEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isInteger(entryId) || entryId <= 0) notFound();

  const entry = await getJournalEntry(entryId);
  if (!entry) notFound();

  return <JournalEditor entry={entry} />;
}
