'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteEntry, saveEntry, loadLatestJournalEntry, reserveJournalCopy, copyEntryDraft } from '@/app/actions';
import { loadNoteDraftCards } from '@/app/notes/actions';
import { DocumentAutosave, claimDocumentDraftKey, type DocumentDraft } from '@/lib/note-autosave';
import { JournalContext } from './journal-context';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import { notifyJournalChanged } from './journal-events';
import { JournalEditor } from './journal-editor';
import { JournalDictation } from './journal-dictation';
import { insertNotebookBlock, nextNotebookBlock } from '@/lib/notebook-blocks';
import { JournalReader } from './journal-reader';
import { MarkdownExportButton } from './markdown-export';
import { formatDisplay } from '@/lib/dates';
import { normalizeTags } from '@/lib/knowledge';
import { journalEntryPreview } from '@/lib/journal-workspace';
import { MAX_BLOCKS, newTextBlock, validateBlocks, type JournalBlock } from '@/lib/journal';
import { plainToMarkdown } from '@/lib/recall-presentation';
import type { JournalEntry, ProblemCard } from '@/lib/queries';
import { cn } from '@/lib/cn';
interface JournalDraftDocument { id: string; entryDate: string; title: string; blocks: JournalBlock[]; tags: string[]; pinned: boolean; version?: string }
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
  const [entryDate, setEntryDate] = useState(entry.entryDate);
  const [conflict, setConflict] = useState(false), [resolving, setResolving] = useState(false), [editorEpoch, setEditorEpoch] = useState(0);
  const resolvingRef = useRef(false), copyId = useRef<number | null>(null), versionRef = useRef(entry.version), dateRef = useRef(entry.entryDate);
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
  const canEdit = () => readyRef.current && !recoveryRef.current && !removed.current && !resolvingRef.current;
  const organizing = !ready || Boolean(recovery) || deleting || resolving;
  const flush = useCallback(async (): Promise<boolean> => {
    if (recoveryRef.current) return false;
    return (await saver.current?.flush())?.ok ?? true;
  }, []);
  useEffect(() => {
    let active = true, cleanup = () => {};
    const initialize = async () => {
      let claim: { key: string; release: () => void };
      try { claim = await claimDocumentDraftKey('journal', String(entry.id), window.sessionStorage, navigator.locks); }
      catch {
        claim = { key: `journal:${entry.id}:fallback:${crypto.randomUUID()}`, release: () => {} };
        if (active) setLocalError('Could not retain a tab identity for recovery. Keep this page open until saved.');
      }
      if (!active) { claim.release(); return; }
      const controller = new DocumentAutosave<JournalDraftDocument>(claim.key, `journal:${entry.id}`, async (draft) => {
        const nextTitle = draft.title.trim() || null;
        const result = await saveEntry({ id: entry.id, title: nextTitle, blocks: draft.blocks, tags: draft.tags, pinned: draft.pinned, version: draft.version });
        if (result.ok) {
          notifyJournalChanged({ id: entry.id, patch: { title: nextTitle, preview: journalEntryPreview(draft.blocks), blockCount: draft.blocks.length, tags: draft.tags, pinned: draft.pinned, updatedAt: new Date().toISOString() } });
          notifyKnowledgeChanged();
        }
        return result;
      }, (state) => {
        if (!active) return;
        setStatus(state.status); setConflict(Boolean(state.conflict)); setRestored(false); setError(state.error ?? ''); setLocalError(state.localError ?? '');
      }, (version) => { if (version) versionRef.current = version; }, 'journal entry');
      saver.current = controller;
      const automatic = () => { if (!recoveryRef.current) void controller.flush(false); };
      const hide = () => { if (document.visibilityState === 'hidden') automatic(); };
      const warn = (event: BeforeUnloadEvent) => { if (controller.hasPending()) { event.preventDefault(); event.returnValue = ''; } };
      document.addEventListener('visibilitychange', hide);
      window.addEventListener('online', automatic); window.addEventListener('pagehide', automatic); window.addEventListener('beforeunload', warn);
      cleanup = () => {
        controller.stop(); claim.release();
        document.removeEventListener('visibilitychange', hide);
        window.removeEventListener('online', automatic); window.removeEventListener('pagehide', automatic); window.removeEventListener('beforeunload', warn);
      };
      const draft = await controller.readDraft();
      if (!active) return;
      if (draft) { recoveryRef.current = draft; setRecovery(draft); }
      readyRef.current = true; setReady(true);
    };
    void initialize();
    return () => { active = false; readyRef.current = false; cleanup(); };
  }, [entry.id]);
  const touch = () => {
    if (!canEdit()) return;
    copyId.current = null;
    saver.current?.change({ id: `journal:${entry.id}`, entryDate: dateRef.current, version: versionRef.current, title: titleRef.current, blocks: blocksRef.current, tags: tagsRef.current, pinned: pinnedRef.current });
  };
  const changeBlocks = (next: JournalBlock[]) => { if (!canEdit()) return false; blocksRef.current = next; setBlocks(next); touch(); return true; };
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    versionRef.current = draft.note.version; dateRef.current = draft.note.entryDate; setEntryDate(draft.note.entryDate); setEditorEpoch((before) => before + 1);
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
  const loadLatest = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      const latest = await loadLatestJournalEntry(entry.id);
      if (!latest) { setError('The saved entry was deleted. Keep your draft as a copy to recover it.'); return; }
      const ids = latest.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
      const rows = ids.length ? await loadNoteDraftCards(ids) : [];
      await saver.current?.useSaved();
      versionRef.current = latest.version; dateRef.current = latest.entryDate; setEntryDate(latest.entryDate);
      blocksRef.current = latest.blocks; titleRef.current = latest.title ?? ''; tagsRef.current = latest.tags; pinnedRef.current = latest.pinned;
      setBlocks(latest.blocks); setTitle(titleRef.current); setTags(latest.tags); setTagText(latest.tags.join(', ')); setPinned(latest.pinned);
      setCards(Object.fromEntries(rows.map((card) => [card.id, card]))); setEditorEpoch((before) => before + 1); setFocusBlockId(null); setConflict(false); setError('');
      notifyJournalChanged({ id: entry.id, patch: { entryDate: latest.entryDate, title: latest.title, tags: latest.tags, pinned: latest.pinned, preview: journalEntryPreview(latest.blocks), blockCount: latest.blocks.length, updatedAt: latest.updatedAt } });
      notifyKnowledgeChanged();
    } catch { setError('Could not load the latest entry. Your browser draft is retained; try again.'); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const keepDraft = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      if (copyId.current === null) {
        const reservation = await reserveJournalCopy();
        if (!reservation.ok) { setError(reservation.error); return; }
        copyId.current = reservation.id;
      }
      const result = await copyEntryDraft({ id: copyId.current, entryDate: dateRef.current, title: titleRef.current, blocks: blocksRef.current, tags: tagsRef.current, pinned: pinnedRef.current });
      if (!result.ok) { setError(result.error); return; }
      await saver.current?.useSaved();
      notifyJournalChanged({ id: result.id }); notifyKnowledgeChanged(); router.push(`/journal/${result.id}`); router.refresh();
    } catch { setError('Could not finish keeping the copy. Your browser draft is retained; try again.'); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const actions = {
    setTitle: (next: string) => { if (!canEdit()) return; titleRef.current = next; setTitle(next); touch(); },
    insertBlock: (id: string, position: 'before' | 'after', block: JournalBlock) => {
      const next = insertNotebookBlock(blocksRef.current, id, position, block);
      return next ? changeBlocks(next) : false;
    },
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
    if (resolvingRef.current) return;
    if (!window.confirm('Move this journal entry to Trash? You can restore it later.')) return;
    startDelete(async () => {
      removed.current = true;
      try {
        if (!await flush()) { removed.current = false; setError('Save or keep your draft as a copy before moving this entry to Trash.'); return; }
        const result = await deleteEntry(entry.id, versionRef.current);
        if (!result.ok) { removed.current = false; setConflict(Boolean(result.conflict)); setError(result.error); return; }
        await saver.current?.deleted().catch(() => {}); notifyJournalChanged({ id: entry.id, removed: true }); notifyKnowledgeChanged(); router.push('/journal?browse=1'); router.refresh();
      } catch { removed.current = false; setError('Could not move this entry to Trash. Try again.'); }
    });
  };
  const editBlock = (id: string) => { setFocusBlockId(id); setMode('edit'); };
  const advancing = useRef(false);
  const advanceBlock = async (id: string) => {
    if (advancing.current || !canEdit()) return;
    advancing.current = true;
    try {
      if (!await flush()) return;
      const target = nextNotebookBlock(blocksRef.current, id);
      if (!target) { if (blocksRef.current.length >= MAX_BLOCKS) setError(`This entry has reached its ${MAX_BLOCKS}-block limit.`); return; }
      if (target.added) { actions.addBlock(target.added); editBlock(target.added.id); }
      else requestAnimationFrame(() => {
        const node = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(target.nextId)}"]`);
        node?.scrollIntoView({ block: 'nearest' }); node?.focus();
      });
    } finally { advancing.current = false; }
  };
  const insertBlock = (id: string, position: 'before' | 'after', block: JournalBlock, discovered: ProblemCard[] = []) => {
    if (!canEdit()) return;
    const next = insertNotebookBlock(blocksRef.current, id, position, block);
    if (!next) { setError('Could not insert the block. Check the block limit or choose an existing position.'); return; }
    if (discovered.length) actions.discoverCards(discovered);
    changeBlocks(next); editBlock(block.id);
  };

  const tagPrefix = tagText.includes(',') ? tagText.slice(0, tagText.lastIndexOf(',') + 1) + ' ' : '';
  const knownTags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  const insertTranscript = (text: string) => {
    const next = [...blocksRef.current, newTextBlock(plainToMarkdown(text))];
    const result = validateBlocks(next);
    if (!result.ok) return result.error;
    return changeBlocks(next) ? null : 'This journal entry is unavailable for editing.';
  };
  return <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]" data-testid="journal-entry-view">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border pb-3"><div className="flex items-center gap-3"><Link href="/journal?browse=1" className="text-xs text-accent lg:hidden">← Entries</Link><span className="text-xs text-muted">{formatDisplay(entryDate)}</span></div><div className="flex flex-wrap items-center gap-2"><span role="status" className="text-[11px] text-muted">{!ready ? 'Checking browser drafts…' : recovery ? 'Unsaved browser draft found' : conflict ? 'Conflicting changes · draft kept' : restored ? 'Draft restored · not saved' : ({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[status]}</span><MarkdownExportButton kind="journal" id={String(entry.id)} disabled={organizing || conflict} beforeExport={flush} /><button type="button" disabled={organizing} aria-pressed={pinned} onClick={() => organize({ pinned: !pinned })} className={cn('rounded-lg border border-panel-border px-2 py-1.5 text-xs disabled:opacity-50', pinned ? 'text-accent' : 'text-muted')}>{pinned ? 'Unpin entry' : 'Pin entry'}</button><button type="button" aria-expanded={contextOpen} onClick={() => setContextOpen(!contextOpen)} className="rounded-lg border border-panel-border px-2 py-1.5 text-xs text-muted">{contextOpen ? 'Hide context' : 'Context'}</button><button type="button" onClick={() => { setFocusBlockId(null); setMode(mode === 'read' ? 'edit' : 'read'); }} className="rounded-lg bg-accent/15 px-3 py-1.5 text-xs text-accent">{mode === 'read' ? 'Edit' : 'Done'}</button><button type="button" onClick={onDelete} disabled={!ready || deleting || resolving} className="rounded-lg border border-rose-400/25 px-2 py-1.5 text-xs text-rose-300 disabled:opacity-50">{deleting ? 'Moving…' : 'Move to Trash'}</button></div></header>
    <div className="flex flex-wrap items-center gap-2"><label htmlFor={`journal-tags-${entry.id}`} className="text-xs text-muted">Tags</label><input id={`journal-tags-${entry.id}`} aria-label="Journal tags" value={tagText} disabled={organizing} onChange={(event) => changeTags(event.target.value)} onBlur={saveTags} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveTags(); } }} list={`journal-tag-suggestions-${entry.id}`} placeholder="hash-map, reflection…" className="min-w-0 flex-1 rounded-lg border border-panel-border bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-accent" /><datalist id={`journal-tag-suggestions-${entry.id}`}>{knownTags.map((tag) => <option key={tag} value={`${tagPrefix}${tag}`} />)}</datalist><span className="text-[10px] text-muted">Separate with commas</span></div>
    {error && <div role="alert" className="flex gap-3 text-xs text-rose-300"><span>{error}</span>{!conflict && <button type="button" onClick={() => void flush()} className="underline">Retry save</button>}</div>}
    {conflict && <section role="alert" aria-label="Journal save conflict" className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4"><h2 className="text-sm font-semibold text-amber-100">This entry changed elsewhere</h2><p className="text-xs leading-relaxed text-slate-300">Saving is paused. Your draft is kept in this browser. Load the latest saved version to replace it, or keep your work as a separate entry to compare and merge.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={resolving} onClick={() => void loadLatest()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200 disabled:opacity-50">Load latest saved version</button><button type="button" disabled={resolving} onClick={() => void keepDraft()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Keep my draft as a copy</button></div></section>}
    {localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{localError}</p>}
    {recovery && <section aria-label="Recover unsaved journal entry" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h2 className="text-sm font-semibold text-white">Unsaved draft found</h2><p className="text-xs text-slate-300">Restore the browser draft to review it, or continue with the saved entry.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved entry</button></div></section>}
    {restored && <button type="button" onClick={() => void flush()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    <div inert={!ready || Boolean(recovery) || deleting || resolving} className={cn('grid min-w-0 gap-4', contextOpen && '2xl:grid-cols-[minmax(0,1fr)_280px]')}>
      <div className="min-w-0 space-y-4">
        <JournalDictation onInsert={insertTranscript} />
        {mode === 'read' ? <div className="space-y-4"><h1 className="break-words text-2xl font-semibold tracking-tight text-white">{title || 'Untitled entry'}</h1><JournalReader zoomScope={`journal:${entry.id}`} key={editorEpoch} blocks={blocks} cards={cards} onMoveBlock={actions.moveBlock} onRemoveBlock={actions.removeBlock} onEditBlock={editBlock} onDuplicateBlock={actions.duplicateBlock} onMoveBlockTo={actions.moveBlockTo} onInsertBlock={insertBlock} onAdvanceBlock={(id) => void advanceBlock(id)} /></div> : <JournalEditor zoomScope={`journal:${entry.id}`} key={editorEpoch} entryDate={entryDate} title={title} blocks={blocks} cards={cards} actions={actions} focusBlockId={focusBlockId} onCommit={flush} />}
      </div>
      <JournalContext id={entry.id} title={title} blocks={blocks} open={contextOpen} onClose={() => setContextOpen(false)} />
    </div>
  </div>;
}
