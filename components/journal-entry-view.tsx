'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteEntry, saveEntry } from '@/app/actions';
import { loadNoteDraftCards } from '@/app/notes/actions';
import { DocumentAutosave, documentDraftKey, type DocumentDraft } from '@/lib/note-autosave';
import { JournalContext } from './journal-context';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import { notifyJournalChanged } from './journal-events';
import { JournalEditor } from './journal-editor';
import { JournalReader } from './journal-reader';
import { formatDisplay } from '@/lib/dates';
import { normalizeTags } from '@/lib/knowledge';
import { journalEntryPreview } from '@/lib/journal-workspace';
import { newCodeBlock, newTextBlock, type JournalBlock } from '@/lib/journal';
import type { JournalEntry, ProblemCard } from '@/lib/queries';
import { cn } from '@/lib/cn';
interface JournalDraftDocument { id: string; entryDate: string; title: string; blocks: JournalBlock[]; tags: string[]; pinned: boolean }
type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
export function JournalEntryView({ entry, cards: initialCards }: { entry: JournalEntry; cards: ProblemCard[] }) {
  const router = useRouter();
  const { documents } = useKnowledge();
  const [mode, setMode] = useState<'read' | 'edit'>(entry.blocks.length ? 'read' : 'edit');
  const [title, setTitle] = useState(entry.title ?? '');
  const [blocks, setBlocks] = useState<JournalBlock[]>(entry.blocks);
  const [tagText, setTagText] = useState(entry.tags.join(', '));
  const [tags, setTags] = useState(entry.tags);
  const [pinned, setPinned] = useState(entry.pinned);
  const [contextOpen, setContextOpen] = useState(false);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState('');
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const blocksRef = useRef(blocks), titleRef = useRef(title), tagsRef = useRef(tags), pinnedRef = useRef(pinned), removed = useRef(false);
  const saver = useRef<DocumentAutosave<JournalDraftDocument> | null>(null);
  const readyRef = useRef(false), recoveryRef = useRef<DocumentDraft<JournalDraftDocument> | null>(null);
  const [ready, setReady] = useState(false), [restored, setRestored] = useState(false);
  const [recovery, setRecovery] = useState<DocumentDraft<JournalDraftDocument> | null>(null);
  const [localError, setLocalError] = useState('');
  const canEdit = () => readyRef.current && !recoveryRef.current && !removed.current;
  const organizing = !ready || Boolean(recovery) || deleting;
  const flush = useCallback(async (): Promise<boolean> => {
    if (recoveryRef.current) return false;
    return (await saver.current?.flush())?.ok ?? true;
  }, []);
  useEffect(() => {
    let active = true;
    let key: string;
    try { key = documentDraftKey('journal', String(entry.id), window.sessionStorage); }
    catch { key = `journal:${entry.id}:fallback`; }
    const controller = new DocumentAutosave<JournalDraftDocument>(key, `journal:${entry.id}`, async (draft) => {
      const nextTitle = draft.title.trim() || null;
      const result = await saveEntry({ id: entry.id, title: nextTitle, blocks: draft.blocks, tags: draft.tags, pinned: draft.pinned });
      if (result.ok) {
        notifyJournalChanged({ id: entry.id, patch: { title: nextTitle, preview: journalEntryPreview(draft.blocks), blockCount: draft.blocks.length, tags: draft.tags, pinned: draft.pinned, updatedAt: new Date().toISOString() } });
        notifyKnowledgeChanged();
      }
      return result;
    }, (state) => {
      if (!active) return;
      setStatus(state.status); setRestored(false); setError(state.error ?? ''); setLocalError(state.localError ?? '');
    }, () => {}, 'journal entry');
    saver.current = controller;
    void controller.readDraft().then((draft) => {
      if (!active) return;
      if (draft) { recoveryRef.current = draft; setRecovery(draft); }
      readyRef.current = true; setReady(true);
    });
    const automatic = () => { if (!recoveryRef.current) void controller.flush(false); };
    const hide = () => { if (document.visibilityState === 'hidden') automatic(); };
    const warn = (event: BeforeUnloadEvent) => { if (controller.hasPending()) { event.preventDefault(); event.returnValue = ''; } };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('online', automatic); window.addEventListener('pagehide', automatic); window.addEventListener('beforeunload', warn);
    return () => {
      active = false; readyRef.current = false; controller.stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('online', automatic); window.removeEventListener('pagehide', automatic); window.removeEventListener('beforeunload', warn);
    };
  }, [entry.id]);
  const touch = () => {
    if (!canEdit()) return;
    saver.current?.change({ id: `journal:${entry.id}`, entryDate: entry.entryDate, title: titleRef.current, blocks: blocksRef.current, tags: tagsRef.current, pinned: pinnedRef.current });
  };
  const changeBlocks = (next: JournalBlock[]) => { if (!canEdit()) return; blocksRef.current = next; setBlocks(next); touch(); };
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    blocksRef.current = draft.note.blocks; titleRef.current = draft.note.title; tagsRef.current = draft.note.tags; pinnedRef.current = draft.note.pinned;
    setBlocks(draft.note.blocks); setTitle(draft.note.title); setTags(draft.note.tags); setTagText(draft.note.tags.join(', ')); setPinned(draft.note.pinned);
    recoveryRef.current = null; setRecovery(null); setMode('edit'); setFocusBlockId(null);
    saver.current.recover(draft); setRestored(true);
    const ids = draft.note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
    if (ids.length) void loadNoteDraftCards(ids).then((rows) => setCards((before) => ({ ...before, ...Object.fromEntries(rows.map((card) => [card.id, card])) }))).catch(() => setLocalError('Linked problem details could not load. Reopen this entry when online; your draft is retained.'));
  };
  const discardDraft = async () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    try { await saver.current.discard(draft.token); recoveryRef.current = null; setRecovery(null); setStatus('idle'); setError(''); }
    catch { setError('Could not discard the browser draft. Try again.'); }
  };
  const actions = {
    setTitle: (next: string) => { if (!canEdit()) return; titleRef.current = next; setTitle(next); touch(); },
    addBlock: (block: JournalBlock) => changeBlocks([...blocksRef.current, block]),
    updateBlock: (id: string, updater: (block: JournalBlock) => JournalBlock) => changeBlocks(blocksRef.current.map((block) => block.id === id ? updater(block) : block)),
    removeBlock: (id: string) => changeBlocks(blocksRef.current.filter((block) => block.id !== id)),
    moveBlock: (id: string, direction: -1 | 1) => {
      const next = [...blocksRef.current], index = next.findIndex((block) => block.id === id), target = index + direction;
      if (index < 0 || target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]]; changeBlocks(next);
    },
    duplicateBlock: (id: string): string | null => {
      const index = blocksRef.current.findIndex((block) => block.id === id); if (index < 0) return null;
      const copy = { ...structuredClone(blocksRef.current[index]), id: crypto.randomUUID() } as JournalBlock;
      const next = [...blocksRef.current]; next.splice(index + 1, 0, copy); changeBlocks(next); return copy.id;
    },
    moveBlockTo: (id: string, position: 'top' | 'bottom') => {
      const source = blocksRef.current.find((block) => block.id === id); if (!source) return;
      const rest = blocksRef.current.filter((block) => block.id !== id); changeBlocks(position === 'top' ? [source, ...rest] : [...rest, source]);
    },
    discoverCards: (discovered: ProblemCard[]) => setCards((before) => ({ ...before, ...Object.fromEntries(discovered.map((card) => [card.id, card])) })),
  };
  const organize = (patch: { tags?: string[]; pinned?: boolean }) => {
    if (!canEdit()) return;
    if (patch.tags) { tagsRef.current = normalizeTags(patch.tags); setTags(tagsRef.current); }
    if (patch.pinned !== undefined) { pinnedRef.current = patch.pinned; setPinned(patch.pinned); }
    touch();
  };
  const changeTags = (text: string) => { if (!canEdit()) return; setTagText(text); organize({ tags: text.split(',') }); };
  const saveTags = () => { if (canEdit()) setTagText(tagsRef.current.join(', ')); };
  const onDelete = () => {
    if (!window.confirm('Delete this journal entry? This cannot be undone.')) return;
    startDelete(async () => {
      removed.current = true; await flush();
      try { await deleteEntry(entry.id); await saver.current?.deleted().catch(() => {}); notifyJournalChanged({ id: entry.id, removed: true }); notifyKnowledgeChanged(); router.push('/journal?browse=1'); }
      catch { removed.current = false; setError('Could not delete this entry. Try again.'); }
    });
  };
  const editBlock = (id: string) => { setFocusBlockId(id); setMode('edit'); };
  const insertBlock = (id: string, position: 'before' | 'after', type: 'text' | 'code') => {
    const block = type === 'text' ? newTextBlock() : newCodeBlock(), next = [...blocksRef.current];
    const index = next.findIndex((item) => item.id === id); if (index < 0) return;
    next.splice(index + (position === 'after' ? 1 : 0), 0, block); changeBlocks(next); editBlock(block.id);
  };
  const tagPrefix = tagText.includes(',') ? tagText.slice(0, tagText.lastIndexOf(',') + 1) + ' ' : '';
  const knownTags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  return <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]" data-testid="journal-entry-view">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border pb-3"><div className="flex items-center gap-3"><Link href="/journal?browse=1" className="text-xs text-accent lg:hidden">← Entries</Link><span className="text-xs text-muted">{formatDisplay(entry.entryDate)}</span></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-[11px] text-muted">{!ready ? 'Checking browser drafts…' : recovery ? 'Unsaved browser draft found' : restored ? 'Draft restored · not saved' : ({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[status]}</span><button type="button" disabled={organizing} aria-pressed={pinned} onClick={() => organize({ pinned: !pinned })} className={cn('rounded-lg border border-panel-border px-2 py-1.5 text-xs disabled:opacity-50', pinned ? 'text-accent' : 'text-muted')}>{pinned ? 'Unpin entry' : 'Pin entry'}</button><button type="button" aria-expanded={contextOpen} onClick={() => setContextOpen(!contextOpen)} className="rounded-lg border border-panel-border px-2 py-1.5 text-xs text-muted">{contextOpen ? 'Hide context' : 'Context'}</button><button type="button" onClick={() => { setFocusBlockId(null); setMode(mode === 'read' ? 'edit' : 'read'); }} className="rounded-lg bg-accent/15 px-3 py-1.5 text-xs text-accent">{mode === 'read' ? 'Edit' : 'Done'}</button><details className="relative"><summary aria-label="Entry actions" className="cursor-pointer list-none rounded px-2 py-1 text-muted">•••</summary><div className="absolute right-0 z-20 mt-2 w-40 rounded-lg border border-panel-border bg-panel p-1 shadow-xl"><button type="button" onClick={onDelete} disabled={!ready || deleting} className="w-full rounded px-3 py-2 text-left text-xs text-rose-300 hover:bg-white/5">{deleting ? 'Deleting…' : 'Delete entry'}</button></div></details></div></header>
    <div className="flex flex-wrap items-center gap-2"><label htmlFor={`journal-tags-${entry.id}`} className="text-xs text-muted">Tags</label><input id={`journal-tags-${entry.id}`} aria-label="Journal tags" value={tagText} disabled={organizing} onChange={(event) => changeTags(event.target.value)} onBlur={saveTags} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveTags(); } }} list={`journal-tag-suggestions-${entry.id}`} placeholder="hash-map, reflection…" className="min-w-0 flex-1 rounded-lg border border-panel-border bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-accent" /><datalist id={`journal-tag-suggestions-${entry.id}`}>{knownTags.map((tag) => <option key={tag} value={`${tagPrefix}${tag}`} />)}</datalist><span className="text-[10px] text-muted">Separate with commas</span></div>
    {error && <div role="alert" className="flex gap-3 text-xs text-rose-300"><span>{error}</span><button type="button" onClick={() => void flush()} className="underline">Retry save</button></div>}
    {localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{localError}</p>}
    {recovery && <section aria-label="Recover unsaved journal entry" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h2 className="text-sm font-semibold text-white">Unsaved draft found</h2><p className="text-xs text-slate-300">Restore the browser draft to review it, or continue with the saved entry.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved entry</button></div></section>}
    {restored && <button type="button" onClick={() => void flush()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    <div inert={!ready || Boolean(recovery) || deleting} className={cn('grid min-w-0 gap-4', contextOpen && '2xl:grid-cols-[minmax(0,1fr)_280px]')}><div className="min-w-0">{mode === 'read' ? <div className="space-y-4"><h1 className="break-words text-2xl font-semibold tracking-tight text-white">{title || 'Untitled entry'}</h1><JournalReader blocks={blocks} cards={cards} onMoveBlock={actions.moveBlock} onRemoveBlock={actions.removeBlock} onEditBlock={editBlock} onDuplicateBlock={actions.duplicateBlock} onMoveBlockTo={actions.moveBlockTo} onInsertBlock={insertBlock} /></div> : <JournalEditor entryDate={entry.entryDate} title={title} blocks={blocks} cards={cards} actions={actions} focusBlockId={focusBlockId} />}</div><JournalContext id={entry.id} title={title} blocks={blocks} open={contextOpen} onClose={() => setContextOpen(false)} /></div>
  </div>;
}
