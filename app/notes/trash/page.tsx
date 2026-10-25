import { getTrashedNotes } from '@/lib/knowledge-queries';
import { NotesTrash } from '@/components/notes-trash';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notes Trash' };
export default async function NotesTrashPage() { return <NotesTrash notes={await getTrashedNotes()} />; }
