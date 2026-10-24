import { notFound } from 'next/navigation';
import { JournalEntryView } from '@/components/journal-entry-view';
import type { ProblemBlock } from '@/lib/journal';
import { getJournalEntry, getProblemCards } from '@/lib/queries';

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

  const problemIds = entry.blocks
    .filter((block): block is ProblemBlock => block.type === 'problem')
    .map((block) => block.problemId);
  const cards = await getProblemCards(problemIds);

  return <JournalEntryView key={entry.id} entry={entry} cards={cards} />;
}
