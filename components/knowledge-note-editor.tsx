'use client';
import { JournalEditor } from './journal-editor';
import { useNoteDocument } from './note-document-context';

export function KnowledgeNoteEditor() {
  const document = useNoteDocument();
  if (!document) return null;
  const { note, cards, actions, status, error, flush, ready, recovery, localError, restoreDraft, discardDraft } = document;
  return <div data-testid="knowledge-note-editor" className="min-w-0 space-y-5">
    <p role="status" className="text-xs text-muted">{status}</p>
    {localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{localError}</p>}
    {recovery && <section aria-label="Recover unsaved note" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h3 className="text-sm font-semibold text-white">Unsaved draft found</h3><p className="text-xs leading-relaxed text-slate-300">Restore the browser draft to review your changes, or continue with the saved note.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved note</button></div></section>}
    {!recovery && status === 'Draft restored · not saved' && <button type="button" onClick={() => void flush()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    {error && <div role="alert" className="text-xs text-rose-300">{error} <button type="button" className="underline" onClick={() => void flush()}>Retry save</button></div>}
    <h2 className="break-words text-2xl font-semibold text-white">{note.title || 'Untitled'}</h2>
    <div inert={!ready || Boolean(recovery)}><JournalEditor solution emptyMessage="Add a block to start your note, or paste an image." entryDate="" title="" blocks={note.blocks} cards={cards} actions={actions} /></div>
  </div>;
}
