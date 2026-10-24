'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteNote, saveNote } from '@/app/notes/actions';
import { JournalEditor, type JournalEditorActions } from './journal-editor';
import { DocumentConnections } from './document-connections';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import type { KnowledgeNote } from '@/lib/knowledge-queries';
import type { ProblemCard } from '@/lib/queries';
import type { JournalBlock } from '@/lib/journal';

export function KnowledgeNoteEditor({ note, initialCards }: { note: KnowledgeNote; initialCards: ProblemCard[] }) {
  const router = useRouter();
  const { documents } = useKnowledge();
  const [value, setValue] = useState(note);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [status, setStatus] = useState('Autosaves');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [folderDraft, setFolderDraft] = useState<{ value: string; base: string } | null>(null);
  const folderValue = folderDraft && folderDraft.base === note.folder ? folderDraft.value : note.folder;
  const [tagText, setTagText] = useState(note.tags.join(', '));
  const knownTags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  const tagPrefix = tagText.includes(',') ? tagText.slice(0, tagText.lastIndexOf(',') + 1) + ' ' : '';
  const current = useRef(note);
  const revision = useRef(0), saved = useRef(0), saving = useRef(false), mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { current.current = { ...current.current, folder: folderValue }; }, [folderValue]);
  const flush = useCallback(async () => {
    if (saving.current || saved.current === revision.current) return;
    saving.current = true;
    if (mounted.current) setStatus('Saving…');
    try {
      while (saved.current !== revision.current) {
        const version = revision.current;
        const result = await saveNote(current.current);
        if (!result.ok) throw new Error(result.error);
        saved.current = version;
      }
      if (mounted.current) { setStatus('Saved ✓'); setError(''); }
      notifyKnowledgeChanged();
    } catch (failure) {
      if (mounted.current) { setStatus('Save failed'); setError(failure instanceof Error ? failure.message : 'Could not save'); }
    } finally { saving.current = false; }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', hide);
    return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); document.removeEventListener('visibilitychange', hide); void flush(); };
  }, [flush]);
  const change = (patch: Partial<KnowledgeNote>) => {
    current.current = { ...current.current, folder: folderValue, ...patch };
    revision.current++;
    setValue(current.current); setStatus('Unsaved changes…');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  };
  const actions: JournalEditorActions = {
    setTitle: (title) => change({ title }),
    addBlock: (block) => change({ blocks: [...current.current.blocks, block] }),
    updateBlock: (id, updater) => change({ blocks: current.current.blocks.map((block) => block.id === id ? updater(block) : block) }),
    removeBlock: (id) => change({ blocks: current.current.blocks.filter((block) => block.id !== id) }),
    moveBlock: (id, direction) => {
      const next = [...current.current.blocks];
      const index = next.findIndex((block) => block.id === id), target = index + direction;
      if (index < 0 || target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]];
      change({ blocks: next });
    },
    discoverCards: (discovered) => setCards((prev) => ({ ...prev, ...Object.fromEntries(discovered.map((card) => [card.id, card])) })),
  };
  const remove = async () => {
    if (!window.confirm('Delete this note? Links to it will become unresolved.')) return;
    setDeleting(true);
    if (timer.current) clearTimeout(timer.current);
    await flush();
    const result = await deleteNote(note.id);
    if (result.ok) { notifyKnowledgeChanged(); router.push('/notes'); router.refresh(); }
    else { setError(result.error ?? 'Could not delete'); setDeleting(false); }
  };
  return <div data-testid="knowledge-note-editor" className="min-w-0 space-y-5">
    <div className="flex items-center justify-between gap-2 text-xs"><span role="status" className="text-muted">{status}</span><button type="button" disabled={deleting} onClick={() => void remove()} className="cursor-pointer text-rose-300 disabled:opacity-40">{deleting ? 'Deleting…' : 'Delete note'}</button></div>
    {error && <div role="alert" className="text-xs text-rose-300">{error} <button type="button" className="underline" onClick={() => void flush()}>Retry save</button></div>}
    <input aria-label="Note title" value={value.title} onChange={(event) => change({ title: event.target.value })} placeholder="Untitled" className="w-full min-w-0 bg-transparent text-2xl font-semibold text-white outline-none" />
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="text-xs text-muted">Folder<input aria-label="Note folder" value={folderValue} placeholder="e.g. Algorithms/Patterns" onChange={(event) => { setFolderDraft({ value: event.target.value, base: note.folder }); change({ folder: event.target.value }); }} className="mt-1 w-full rounded-md border border-panel-border bg-transparent px-2 py-1.5 text-slate-200 outline-none focus:border-accent" /></label>
      <label className="text-xs text-muted">Tags<input aria-label="Note tags" list={`note-tags-${note.id}`} value={tagText} placeholder="hash-map, interview" onChange={(event) => { setTagText(event.target.value); change({ tags: event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) }); }} className="mt-1 w-full rounded-md border border-panel-border bg-transparent px-2 py-1.5 text-slate-200 outline-none focus:border-accent" /></label>
    </div>
    <datalist id={`note-tags-${note.id}`}>{knownTags.map((tag) => <option key={tag} value={`${tagPrefix}${tag}`} label={`#${tag}`} />)}</datalist>
    <p className="text-xs text-muted">Reuse a problem pattern such as #sliding-window to group related notes. Tags don’t create graph links.</p>
    <JournalEditor solution emptyMessage="Add a block to start your note, or paste an image." entryDate="" title="" blocks={value.blocks as JournalBlock[]} cards={cards} actions={actions} />
    <DocumentConnections documentId={`note:${note.id}`} />
  </div>;
}
