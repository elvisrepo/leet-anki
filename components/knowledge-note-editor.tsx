'use client';
import { RecallSelection, RecallSourceFocus } from './recall/create';
import { RecallLibrary } from './recall/library';
import { JournalEditor } from './journal-editor';
import { MarkdownExportButton } from './markdown-export';
import { useNoteDocument } from './note-document-context';

export function KnowledgeNoteEditor() {
  const document = useNoteDocument();
  if (!document) return null;
  const { note, editorEpoch, cards, actions, status, error, flush, ready, recovery, localError, restoreDraft, discardDraft, conflict, resolving, loadLatest, keepDraft } = document;
  return <div data-testid="knowledge-note-editor" className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-xs text-muted">{status}</p><MarkdownExportButton kind="note" id={note.id} disabled={!ready || Boolean(recovery) || conflict || resolving || document.deleting} beforeExport={async () => (await flush()).ok} /></div>
    {localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{localError}</p>}
    {recovery && <section aria-label="Recover unsaved note" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h3 className="text-sm font-semibold text-white">Unsaved draft found</h3><p className="text-xs leading-relaxed text-slate-300">Restore the browser draft to review your changes, or continue with the saved note.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved note</button></div></section>}
    {!recovery && status === 'Draft restored · not saved' && <button type="button" onClick={() => void flush()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    {conflict && <section role="alert" aria-label="Note save conflict" className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4"><h3 className="text-sm font-semibold text-amber-100">This note changed elsewhere</h3><p className="text-xs leading-relaxed text-slate-300">Saving is paused. Your draft is kept in this browser. Load the latest saved version to replace this draft, or keep your work as a separate note to compare and merge.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={resolving} onClick={() => void loadLatest()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200 disabled:opacity-50">Load latest saved version</button><button type="button" disabled={resolving} onClick={() => void keepDraft()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Keep my draft as a copy</button></div></section>}
    {error && <div role="alert" className="text-xs text-rose-300">{error} {!conflict && <button type="button" className="underline" onClick={() => void flush()}>Retry save</button>}</div>}
    <h2 className="break-words text-2xl font-semibold text-white">{note.title || 'Untitled'}</h2>
    <RecallSelection source={{ noteId: note.id }} scopeSelector='[data-recall-blocks="note"]' beforeCreate={async () => (await flush()).ok} disabled={!ready || Boolean(recovery) || conflict || resolving || document.deleting} />
    <RecallLibrary noteId={note.id} />
    <RecallSourceFocus scopeSelector='[data-recall-blocks="note"]' />
    <div data-recall-blocks="note" inert={!ready || Boolean(recovery) || resolving}><JournalEditor zoomScope={`note:${note.id}`} key={editorEpoch} solution emptyMessage="Add a block to start your note, or paste an image." entryDate="" title="" blocks={note.blocks} cards={cards} actions={actions} onCommit={async () => (await flush()).ok} /></div>
  </div>;
}
