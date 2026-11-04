import { notFound } from 'next/navigation';
import { getKnowledgeSnapshot, getKnowledgeFolders, getKnowledgeNote, getProblemNote, getPinnedKnowledgeNoteIds } from '@/lib/knowledge-queries';
import { getProblemCards } from '@/lib/queries';
import { NotesWorkspace } from '@/components/notes-workspace';
import { NoteDocumentProvider } from '@/components/note-document-context';
import { KnowledgeNoteEditor } from '@/components/knowledge-note-editor';
import { NotesProblemNoteForm } from '@/components/notes/problem-note-form';
import Link from 'next/link';
import { readKnowledgeSources } from '@/lib/knowledge-index';
import { db } from '@/lib/db/client';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notes' };
export default async function NotesPage({ params, searchParams }: { params: Promise<{ id?: string[] }>; searchParams: Promise<{ graph?: string; focus?: string; create?: string; tag?: string }> }) {
  const [{ id }, search, documents, folders, pinnedIds] = await Promise.all([params, searchParams, getKnowledgeSnapshot(), getKnowledgeFolders(), getPinnedKnowledgeNoteIds()]);
  if (id?.length === 2 && id[0] === 'problem' && /^[1-9]\d*$/.test(id[1])) {
    const problem = await getProblemNote(Number(id[1]));
    if (!problem) notFound();
    const currentId = `problem-note:${problem.id}`;
    const [source] = await readKnowledgeSources(db, [currentId]);
    return <NotesWorkspace key={currentId} initialSnapshot={documents} folders={folders} initialPinnedIds={pinnedIds}
      currentId={currentId} contextBlocks={source?.blocks} graph={(search.graph === '1' || search.graph === 'expanded')} focus={search.focus} initialTag={search.tag}>
      <div data-testid="problem-note-editor" className="space-y-5">
        <header className="space-y-2"><p className="text-xs text-muted">Problem notes</p><h2 className="text-xl font-semibold text-white">{problem.title}</h2>
          <Link href={`/problems/${problem.slug}#problem-notes`} className="inline-block text-xs text-accent hover:underline">Open problem →</Link></header>
        <NotesProblemNoteForm problemId={problem.id} design={problem.track === 'design'} initial={{ keyInsight: problem.keyInsight ?? '', commonMistake: problem.commonMistake ?? '', notes: problem.notes ?? '', notesFormat: problem.notesFormat ?? 'plain' }} />
      </div>
    </NotesWorkspace>;
  }
  if (id && id.length !== 1) notFound();
  const note = id?.[0] ? await getKnowledgeNote(id[0]) : null;
  if (id?.[0] && !note) notFound();
  const cards = note ? await getProblemCards(note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : [])) : [];
  const workspace = <NotesWorkspace key={`${note?.id ?? 'index'}:${search.graph}:${search.focus}:${search.tag}`} initialSnapshot={documents} folders={folders} initialPinnedIds={pinnedIds} currentId={note ? `note:${note.id}` : undefined} graph={(search.graph === '1' || search.graph === 'expanded')} focus={search.focus} createTitle={search.create} initialTag={search.tag}>{note && <KnowledgeNoteEditor />}</NotesWorkspace>;
  return note ? <NoteDocumentProvider key={note.id} note={note} initialCards={cards}>{workspace}</NoteDocumentProvider> : workspace;
}
