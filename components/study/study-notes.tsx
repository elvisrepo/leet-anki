'use client';

import { insertNotebookBlock } from '@/lib/notebook-blocks';
import { useRouter } from 'next/navigation';
import { forwardRef, useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { saveStudyNote, loadLatestStudyNote } from '@/app/study/actions';
import { loadNoteDraftCards, copyNoteDraft } from '@/app/notes/actions';
import { DocumentAutosave, claimDocumentDraftKey, type DocumentDraft, type DraftDocument, type NoteSaveState } from '@/lib/note-autosave';
import { normalizeTags } from '@/lib/knowledge';
import { RecallSelection, RecallSourceFocus } from '../recall/create';
import { RecallLibrary } from '../recall/library';
import { JournalEditor } from '../journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from '../knowledge-context';
import { MAX_ENTRY_BYTES, serializedBlocksSize, type JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';
import type { StudyUnit } from '@/lib/study';
export interface StudyNotesHandle { append: (block: JournalBlock) => boolean; flush: () => Promise<boolean>; deleted: () => Promise<void> }

function NotebookSize({ blocks, isDraft }: { blocks: JournalBlock[]; isDraft: boolean }) {
  const deferredBlocks = useDeferredValue(blocks);
  const size = useMemo(() => serializedBlocksSize(deferredBlocks), [deferredBlocks]);
  const fraction = size / MAX_ENTRY_BYTES;
  const overLimit = fraction > 1;
  const nearLimit = fraction >= 0.8;
  const warning = overLimit ? 'Over limit' : fraction === 1 ? 'At limit' : nearLimit ? 'Near limit' : '';
  const tone = overLimit ? 'text-rose-300' : nearLimit ? 'text-amber-300' : 'text-muted';
  const fill = overLimit ? 'bg-rose-400' : nearLimit ? 'bg-amber-400' : 'bg-accent';
  const used = size < 1_000 ? `${size} B` : size < 1_000_000 ? `${(size / 1_000).toFixed(1)} KB` : `${(size / 1_000_000).toFixed(2)} MB`;
  const label = isDraft ? 'Draft size' : 'Notebook size';
  const usage = `${used} / ${MAX_ENTRY_BYTES / 1_000_000} MB`;

  return <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={MAX_ENTRY_BYTES}
    aria-valuenow={Math.min(size, MAX_ENTRY_BYTES)} aria-valuetext={`${usage}${warning ? `, ${warning.toLowerCase()}` : ''}`}
    className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${tone}`}>
    <span>{label}</span>
    <span className="whitespace-nowrap tabular-nums">{usage}</span>
    <span className="h-1 w-10 overflow-hidden rounded-full bg-panel-border"><span className={`block h-full rounded-full ${fill}`} style={{ width: `${Math.min(fraction, 1) * 100}%` }} /></span>
    {warning && <span className="font-medium">{warning}</span>}
  </div>;
}

export const StudyNotes = forwardRef<StudyNotesHandle, { unit: StudyUnit; initialCards: ProblemCard[]; onBlocks: (id: string, blocks: JournalBlock[]) => void; embedded?: boolean }>(function StudyNotes({ unit, initialCards, onBlocks, embedded = false }, ref) {
  const router = useRouter();
  const [resolving, setResolving] = useState(false), [editorEpoch, setEditorEpoch] = useState(0);
  const resolvingRef = useRef(false), copyId = useRef<string | null>(null);
  const [blocks, setBlocks] = useState(unit.blocks), [tags, setTags] = useState(unit.tags.join(', '));
  const [state, setState] = useState<NoteSaveState>({ status: 'idle' });
  const [ready, setReady] = useState(false), [restored, setRestored] = useState(false);
  const [recovery, setRecovery] = useState<DocumentDraft<DraftDocument> | null>(null);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const current = useRef<DraftDocument>({ id: `study:${unit.id}`, title: unit.title, blocks: unit.blocks, tags: unit.tags, version: unit.version });
  const saver = useRef<DocumentAutosave<DraftDocument> | null>(null), readyRef = useRef(false), removed = useRef(false);
  const recoveryRef = useRef<DocumentDraft<DraftDocument> | null>(null), restoredRef = useRef(false);
  const { documents } = useKnowledge();
  const canEdit = () => readyRef.current && !recoveryRef.current && !removed.current && !resolvingRef.current;
  const flush = useCallback(async (explicit = false): Promise<boolean> => {
    if (!readyRef.current || resolvingRef.current || recoveryRef.current || (!explicit && restoredRef.current)) return false;
    return (await saver.current?.flush(explicit))?.ok ?? true;
  }, []);
  useEffect(() => {
    let active = true, cleanup = () => {};
    const initialize = async () => {
      let claim: { key: string; release: () => void };
      try { claim = await claimDocumentDraftKey('study', unit.id, window.sessionStorage, navigator.locks); }
      catch {
        claim = { key: `study:${unit.id}:fallback:${crypto.randomUUID()}`, release: () => {} };
        if (active) setState((before) => ({ ...before, localError: 'Could not retain a tab identity for recovery. Keep this page open until saved.' }));
      }
      if (!active) { claim.release(); return; }
      const controller = new DocumentAutosave<DraftDocument>(claim.key, `study:${unit.id}`, async (draft) => {
        const result = await saveStudyNote({ id: unit.id, blocks: draft.blocks, tags: draft.tags, version: draft.version });
        if (result.ok) notifyKnowledgeChanged();
        return result;
      }, (next) => { if (active) { setState(next); restoredRef.current = false; setRestored(false); } }, (version) => { if (version) current.current = { ...current.current, version }; }, 'study notes');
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
  }, [unit.id]);
  const touch = () => { if (canEdit()) { copyId.current = null; saver.current?.change(current.current); } };
  const update = (next: JournalBlock[]): boolean => {
    if (!canEdit()) return false;
    current.current = { ...current.current, blocks: next }; setBlocks(next); onBlocks(unit.id, next); touch(); return true;
  };
  useImperativeHandle(ref, () => ({ append: (block) => update([...current.current.blocks, block]), flush: () => flush(), deleted: async () => { removed.current = true; await saver.current?.deleted().catch(() => {}); } }));
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    current.current = draft.note; setEditorEpoch((before) => before + 1); setBlocks(draft.note.blocks); setTags(draft.note.tags.join(', ')); onBlocks(unit.id, draft.note.blocks);
    recoveryRef.current = null; setRecovery(null); saver.current.recover(draft); restoredRef.current = true; setRestored(true);
    const ids = draft.note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
    if (ids.length) void loadNoteDraftCards(ids).then((rows) => setCards((before) => ({ ...before, ...Object.fromEntries(rows.map((card) => [card.id, card])) }))).catch(() => setState((before) => ({ ...before, localError: 'Linked problem details could not load. Your draft is retained; reopen this lesson when online.' })));
  };
  const discardDraft = async () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    try { await saver.current.discard(draft.token); recoveryRef.current = null; setRecovery(null); setState({ status: 'idle' }); }
    catch { setState((before) => ({ ...before, localError: 'Could not discard the browser draft. Try again.' })); }
  };
  const loadLatest = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      const latest = await loadLatestStudyNote(unit.id);
      if (!latest) { setState((before) => ({ ...before, error: 'The saved chapter or lesson was deleted. Keep your draft as a copy in Notes to recover it.' })); return; }
      const ids = latest.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
      const rows = ids.length ? await loadNoteDraftCards(ids) : [];
      await saver.current?.useSaved();
      current.current = { id: `study:${unit.id}`, title: latest.title, blocks: latest.blocks, tags: latest.tags, version: latest.version };
      setBlocks(latest.blocks); setTags(latest.tags.join(', ')); onBlocks(unit.id, latest.blocks);
      setCards(Object.fromEntries(rows.map((card) => [card.id, card]))); setEditorEpoch((before) => before + 1); notifyKnowledgeChanged();
    } catch { setState((before) => ({ ...before, error: 'Could not load the latest notes. Your browser draft is retained; try again.' })); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const keepDraft = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      copyId.current ??= crypto.randomUUID();
      const result = await copyNoteDraft({ ...current.current, id: copyId.current, folder: '' });
      if (!result.ok) { setState((before) => ({ ...before, error: result.error })); return; }
      await saver.current?.useSaved();
      notifyKnowledgeChanged(); router.push(`/notes/${result.id}`); router.refresh();
    } catch { setState((before) => ({ ...before, error: 'Could not finish keeping the copy. Your browser draft is retained; try again.' })); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const knownTags = [...new Set(documents.flatMap((document) => document.tags))].sort(), prefix = tags.includes(',') ? tags.slice(0, tags.lastIndexOf(',') + 1) + ' ' : '';
  const status = !ready ? 'Checking browser drafts…' : recovery ? 'Unsaved browser draft found' : state.conflict ? 'Conflicting changes · draft kept' : restored ? 'Draft restored · not saved' : ({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[state.status];
  return <div data-testid="study-notes" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">{!embedded && <h2 className="text-sm font-semibold text-white">Notes · {unit.title}</h2>}<span role="status" className="text-[10px] text-muted">{status}</span></div>
      <NotebookSize blocks={recovery?.note.blocks ?? blocks} isDraft={Boolean(recovery)} />
    </div>
    {state.error && <p role="alert" className="text-xs text-rose-300">{state.error} {!state.conflict && <button type="button" onClick={() => void flush(true)} className="underline">Retry save</button>}</p>}
    {state.conflict && <section role="alert" aria-label="Study note save conflict" className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4"><h3 className="text-sm font-semibold text-amber-100">These notes changed elsewhere</h3><p className="text-xs leading-relaxed text-slate-300">Saving is paused. Your draft is kept in this browser. Load the latest saved version to replace it, or keep a separate copy in Notes to compare and merge. Your book or course stays unchanged.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={resolving} onClick={() => void loadLatest()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200 disabled:opacity-50">Load latest saved version</button><button type="button" disabled={resolving} onClick={() => void keepDraft()} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Keep my draft as a copy</button></div></section>}
    {state.localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{state.localError}</p>}
    {recovery && <section aria-label="Recover unsaved study notes" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h3 className="text-sm font-semibold text-white">Unsaved draft found</h3><p className="text-xs text-slate-300">Restore your notes for this chapter or lesson, or continue with the saved notes.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved notes</button></div></section>}
    {restored && <button type="button" onClick={() => void flush(true)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    <RecallSelection source={{ studyUnitId: unit.id }} scopeSelector={embedded ? '[data-recall-blocks="study"], [data-study-dock]' : '[data-recall-blocks="study"]'} beforeCreate={() => flush(true)} disabled={!ready || Boolean(recovery) || resolving || state.conflict} />
    {!embedded && <RecallLibrary studyResourceId={unit.resourceId} />}
    <RecallSourceFocus scopeSelector={embedded ? '[data-recall-blocks="study"], [data-study-dock]' : '[data-recall-blocks="study"]'} />
    <div data-recall-blocks="study" inert={!ready || Boolean(recovery) || resolving} className="min-w-0 space-y-4"><input aria-label="Study note tags" disabled={!ready || Boolean(recovery) || resolving} list="study-tag-suggestions" value={tags} onChange={(event) => { if (!canEdit()) return; setTags(event.target.value); current.current = { ...current.current, tags: normalizeTags(event.target.value.split(',')) }; touch(); }} onBlur={() => setTags(current.current.tags.join(', '))} placeholder="Tags, separated by commas" className="w-full rounded border border-panel-border bg-transparent px-2 py-1.5 text-xs outline-none focus:border-accent" /><datalist id="study-tag-suggestions">{knownTags.map((tag) => <option key={tag} value={`${prefix}${tag}`} />)}</datalist><JournalEditor zoomScope={`study:${unit.id}`} key={editorEpoch} solution entryDate="" title="" blocks={blocks} cards={cards} onCommit={() => flush(true)} emptyMessage="Add text, drawings, code, images, videos, or problems while you study." actions={{
      insertBlock: (id, position, block) => { const next = insertNotebookBlock(current.current.blocks, id, position, block); return next ? update(next) : false; },
      setTitle: () => {}, addBlock: (block) => { update([...current.current.blocks, block]); }, updateBlock: (id, fn) => { update(current.current.blocks.map((block) => block.id === id ? fn(block) : block)); }, removeBlock: (id) => { update(current.current.blocks.filter((block) => block.id !== id)); }, moveBlock: (id, direction) => { const next = [...current.current.blocks], index = next.findIndex((block) => block.id === id), target = index + direction; if (index < 0 || target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; update(next); }, discoverCards: (found) => setCards((before) => ({ ...before, ...Object.fromEntries(found.map((card) => [card.id, card])) })),
    }} /></div>
  </div>;
});
