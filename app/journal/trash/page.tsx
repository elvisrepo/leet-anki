import { getTrashedJournalEntries } from '@/lib/queries';
import { JournalTrash } from '@/components/journal-trash';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Journal Trash' };
export default async function JournalTrashPage() { return <JournalTrash entries={await getTrashedJournalEntries()} />; }
