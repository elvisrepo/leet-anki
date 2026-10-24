'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteEntry, saveEntry } from '@/app/actions';
import { organizeEntry } from '@/app/journal/actions';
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
  const [organizationError, setOrganizationError] = useState('');
  const [organizing, startOrganizing] = useTransition();
  const [contextOpen, setContextOpen] = useState(false);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState('');
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const blocksRef = useRef(blocks), titleRef = useRef(title), mounted = useRef(false), removed = useRef(false);
  const revision = useRef(0), saved = useRef(0), draining = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Serialize body saves and flush on navigation; an older response cannot overwrite newer edits.
  const flush = useCallback((): Promise<boolean> => {
    if (draining.current) return draining.current;
    if (removed.current || revision.current === saved.current) return Promise.resolve(true);
    draining.current = (async () => {
      if (mounted.current) setStatus('saving');
      while (saved.current !== revision.current && !removed.current) {
        const version = revision.current, nextBlocks = blocksRef.current, nextTitle = titleRef.current.trim() || null;
        try {
          const result = await saveEntry({ id: entry.id, title: nextTitle, blocks: nextBlocks });
          if (!result.ok) throw new Error(result.error);
          saved.current = version;
          notifyJournalChanged({ id: entry.id, patch: { title: nextTitle, preview: journalEntryPreview(nextBlocks), blockCount: nextBlocks.length, updatedAt: new Date().toISOString() } });
          notifyKnowledgeChanged();
        } catch (failure) {
          if (mounted.current) { setStatus('error'); setError(failure instanceof Error ? failure.message : 'Could not save.'); }
          return false;
        }
      }
      if (mounted.current) { setStatus('saved'); setError(''); }
      return true;
    })().finally(() => { draining.current = null; });
    return draining.current;
  }, [entry.id]);
  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', hide);
    return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); document.removeEventListener('visibilitychange', hide); void flush(); };
  }, [flush]);
  const touch = () => { revision.current++; setStatus('dirty'); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900); };
  const changeBlocks = (next: JournalBlock[]) => { blocksRef.current = next; setBlocks(next); touch(); };
  const actions = {
    setTitle: (next: string) => { titleRef.current = next; setTitle(next); touch(); },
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
  const organize = (patch: { tags?: string[]; pinned?: boolean }) => startOrganizing(async () => {
    const result = await organizeEntry(entry.id, patch);
    if (!result.ok) { setOrganizationError(result.error); return; }
    setOrganizationError('');
    if (result.tags) { setTags(result.tags); setTagText(result.tags.join(', ')); }
    if (result.pinned !== undefined) setPinned(result.pinned);
    notifyJournalChanged({ id: entry.id, patch: { ...patch, updatedAt: new Date().toISOString() } }); notifyKnowledgeChanged();
  });
  const saveTags = () => { const next = normalizeTags(tagText.split(',')); if (JSON.stringify(next) !== JSON.stringify(tags)) organize({ tags: next }); };
  const onDelete = () => {
    if (!window.confirm('Delete this journal entry? This cannot be undone.')) return;
    startDelete(async () => {
      await flush(); removed.current = true; if (timer.current) clearTimeout(timer.current);
      try { await deleteEntry(entry.id); notifyJournalChanged({ id: entry.id, removed: true }); notifyKnowledgeChanged(); router.push('/journal?browse=1'); }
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
  return <div className="min-w-0 space-y-4" data-testid="journal-entry-view">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border pb-3"><div className="flex items-center gap-3"><Link href="/journal?browse=1" className="text-xs text-accent lg:hidden">← Entries</Link><span className="text-xs text-muted">{formatDisplay(entry.entryDate)}</span></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-[11px] text-muted">{({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[status]}</span><button type="button" disabled={organizing} aria-pressed={pinned} onClick={() => organize({ pinned: !pinned })} className={cn('rounded-lg border border-panel-border px-2 py-1.5 text-xs disabled:opacity-50', pinned ? 'text-accent' : 'text-muted')}>{pinned ? 'Unpin entry' : 'Pin entry'}</button><button type="button" aria-expanded={contextOpen} onClick={() => setContextOpen(!contextOpen)} className="rounded-lg border border-panel-border px-2 py-1.5 text-xs text-muted">{contextOpen ? 'Hide context' : 'Context'}</button><button type="button" onClick={() => { setFocusBlockId(null); setMode(mode === 'read' ? 'edit' : 'read'); }} className="rounded-lg bg-accent/15 px-3 py-1.5 text-xs text-accent">{mode === 'read' ? 'Edit' : 'Done'}</button><details className="relative"><summary aria-label="Entry actions" className="cursor-pointer list-none rounded px-2 py-1 text-muted">•••</summary><div className="absolute right-0 z-20 mt-2 w-40 rounded-lg border border-panel-border bg-panel p-1 shadow-xl"><button type="button" onClick={onDelete} disabled={deleting} className="w-full rounded px-3 py-2 text-left text-xs text-rose-300 hover:bg-white/5">{deleting ? 'Deleting…' : 'Delete entry'}</button></div></details></div></header>
    <div className="flex flex-wrap items-center gap-2"><label htmlFor={`journal-tags-${entry.id}`} className="text-xs text-muted">Tags</label><input id={`journal-tags-${entry.id}`} aria-label="Journal tags" value={tagText} onChange={(event) => setTagText(event.target.value)} onBlur={saveTags} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveTags(); } }} list={`journal-tag-suggestions-${entry.id}`} placeholder="hash-map, reflection…" className="min-w-0 flex-1 rounded-lg border border-panel-border bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-accent" /><datalist id={`journal-tag-suggestions-${entry.id}`}>{knownTags.map((tag) => <option key={tag} value={`${tagPrefix}${tag}`} />)}</datalist><span className="text-[10px] text-muted">Separate with commas</span></div>
    {organizationError && <p role="alert" className="text-xs text-rose-300">{organizationError}</p>}{error && <div role="alert" className="flex gap-3 text-xs text-rose-300"><span>{error}</span><button type="button" onClick={() => void flush()} className="underline">Retry save</button></div>}
    <div className={cn('grid min-w-0 gap-4', contextOpen && '2xl:grid-cols-[minmax(0,1fr)_280px]')}><div className="min-w-0">{mode === 'read' ? <div className="space-y-4"><h1 className="break-words text-2xl font-semibold tracking-tight text-white">{title || 'Untitled entry'}</h1><JournalReader blocks={blocks} cards={cards} onMoveBlock={actions.moveBlock} onRemoveBlock={actions.removeBlock} onEditBlock={editBlock} onDuplicateBlock={actions.duplicateBlock} onMoveBlockTo={actions.moveBlockTo} onInsertBlock={insertBlock} /></div> : <JournalEditor entryDate={entry.entryDate} title={title} blocks={blocks} cards={cards} actions={actions} focusBlockId={focusBlockId} />}</div><JournalContext id={entry.id} title={title} blocks={blocks} open={contextOpen} onClose={() => setContextOpen(false)} /></div>
  </div>;
}
