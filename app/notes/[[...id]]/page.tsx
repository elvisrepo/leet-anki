import { notFound } from 'next/navigation';
import { getKnowledgeDocuments, getKnowledgeFolders, getKnowledgeNote } from '@/lib/knowledge-queries';
import { getProblemCards } from '@/lib/queries';
import { NotesWorkspace } from '@/components/notes-workspace';
import { NoteDocumentProvider } from '@/components/note-document-context';
import { KnowledgeNoteEditor } from '@/components/knowledge-note-editor';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notes' };
export default async function NotesPage({ params, searchParams }: { params: Promise<{ id?: string[] }>; searchParams: Promise<{ graph?: string; focus?: string; create?: string; tag?: string }> }) {
  const [{ id }, search, documents, folders] = await Promise.all([params, searchParams, getKnowledgeDocuments(), getKnowledgeFolders()]);
  if (id && id.length !== 1) notFound();
  const note = id?.[0] ? await getKnowledgeNote(id[0]) : null;
  if (id?.[0] && !note) notFound();
  const cards = note ? await getProblemCards(note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : [])) : [];
  const workspace = <NotesWorkspace key={`${note?.id ?? 'index'}:${search.graph}:${search.focus}:${search.tag}`} initialDocuments={documents} folders={folders} currentId={note ? `note:${note.id}` : undefined} graph={search.graph === '1'} focus={search.focus} createTitle={search.create} initialTag={search.tag}>{note && <KnowledgeNoteEditor />}</NotesWorkspace>;
  return note ? <NoteDocumentProvider key={note.id} note={note} initialCards={cards}>{workspace}</NoteDocumentProvider> : workspace;
}
