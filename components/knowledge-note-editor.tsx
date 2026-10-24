'use client';
import { JournalEditor } from './journal-editor';
import { useNoteDocument } from './note-document-context';

export function KnowledgeNoteEditor() {
  const document = useNoteDocument();
  if (!document) return null;
  const { note, cards, actions, status, error, flush } = document;
  return <div data-testid="knowledge-note-editor" className="min-w-0 space-y-5">
    <p role="status" className="text-xs text-muted">{status}</p>
    {error && <div role="alert" className="text-xs text-rose-300">{error} <button type="button" className="underline" onClick={() => void flush()}>Retry save</button></div>}
    <h2 className="break-words text-2xl font-semibold text-white">{note.title || 'Untitled'}</h2>
    <JournalEditor solution emptyMessage="Add a block to start your note, or paste an image." entryDate="" title="" blocks={note.blocks} cards={cards} actions={actions} />
  </div>;
}
