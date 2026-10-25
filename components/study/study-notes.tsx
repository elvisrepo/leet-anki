'use client';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { saveStudyNote } from '@/app/study/actions';
import { loadNoteDraftCards } from '@/app/notes/actions';
import { DocumentAutosave, documentDraftKey, type DocumentDraft, type DraftDocument, type NoteSaveState } from '@/lib/note-autosave';
import { normalizeTags } from '@/lib/knowledge';
import { JournalEditor } from '../journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from '../knowledge-context';
import type { JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';
import type { StudyUnit } from '@/lib/study';
export interface StudyNotesHandle { append: (block: JournalBlock) => boolean; flush: () => Promise<boolean>; deleted: () => Promise<void> }
export const StudyNotes = forwardRef<StudyNotesHandle, { unit: StudyUnit; initialCards: ProblemCard[]; onBlocks: (id: string, blocks: JournalBlock[]) => void }>(function StudyNotes({ unit, initialCards, onBlocks }, ref) {
  const [blocks, setBlocks] = useState(unit.blocks), [tags, setTags] = useState(unit.tags.join(', '));
  const [state, setState] = useState<NoteSaveState>({ status: 'idle' });
  const [ready, setReady] = useState(false), [restored, setRestored] = useState(false);
  const [recovery, setRecovery] = useState<DocumentDraft<DraftDocument> | null>(null);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const current = useRef<DraftDocument>({ id: `study:${unit.id}`, title: unit.title, blocks: unit.blocks, tags: unit.tags });
  const saver = useRef<DocumentAutosave<DraftDocument> | null>(null), readyRef = useRef(false), removed = useRef(false);
  const recoveryRef = useRef<DocumentDraft<DraftDocument> | null>(null), restoredRef = useRef(false);
  const { documents } = useKnowledge();
  const canEdit = () => readyRef.current && !recoveryRef.current && !removed.current;
  const flush = useCallback(async (explicit = false): Promise<boolean> => {
    if (!readyRef.current || recoveryRef.current || (!explicit && restoredRef.current)) return false;
    return (await saver.current?.flush(explicit))?.ok ?? true;
  }, []);
  useEffect(() => {
    let active = true;
    let key: string;
    try { key = documentDraftKey('study', unit.id, window.sessionStorage); }
    catch { key = `study:${unit.id}:fallback`; }
    const controller = new DocumentAutosave<DraftDocument>(key, `study:${unit.id}`, async (draft) => {
      const result = await saveStudyNote({ id: unit.id, blocks: draft.blocks, tags: draft.tags });
      if (result.ok) notifyKnowledgeChanged();
      return result;
    }, (next) => { if (active) { setState(next); restoredRef.current = false; setRestored(false); } }, () => {}, 'study notes');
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
  }, [unit.id]);
  const touch = () => { if (canEdit()) saver.current?.change(current.current); };
  const update = (next: JournalBlock[]): boolean => {
    if (!canEdit()) return false;
    current.current = { ...current.current, blocks: next }; setBlocks(next); onBlocks(unit.id, next); touch(); return true;
  };
  useImperativeHandle(ref, () => ({ append: (block) => update([...current.current.blocks, block]), flush: () => flush(), deleted: async () => { removed.current = true; await saver.current?.deleted().catch(() => {}); } }));
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    current.current = draft.note; setBlocks(draft.note.blocks); setTags(draft.note.tags.join(', ')); onBlocks(unit.id, draft.note.blocks);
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
  const knownTags = [...new Set(documents.flatMap((document) => document.tags))].sort(), prefix = tags.includes(',') ? tags.slice(0, tags.lastIndexOf(',') + 1) + ' ' : '';
  const status = !ready ? 'Checking browser drafts…' : recovery ? 'Unsaved browser draft found' : restored ? 'Draft restored · not saved' : ({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[state.status];
  return <div data-testid="study-notes" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">Notes · {unit.title}</h2><span role="status" className="text-[10px] text-muted">{status}</span></div>
    {state.error && <p role="alert" className="text-xs text-rose-300">{state.error} <button type="button" onClick={() => void flush(true)} className="underline">Retry save</button></p>}
    {state.localError && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">{state.localError}</p>}
    {recovery && <section aria-label="Recover unsaved study notes" className="space-y-3 rounded-xl border border-accent/40 bg-accent/10 p-4"><h3 className="text-sm font-semibold text-white">Unsaved draft found</h3><p className="text-xs text-slate-300">Restore your notes for this chapter or lesson, or continue with the saved notes.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={restoreDraft} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Restore draft</button><button type="button" onClick={() => void discardDraft()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200">Use saved notes</button></div></section>}
    {restored && <button type="button" onClick={() => void flush(true)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Save recovered draft</button>}
    <div inert={!ready || Boolean(recovery)} className="min-w-0 space-y-4"><input aria-label="Study note tags" disabled={!ready || Boolean(recovery)} list="study-tag-suggestions" value={tags} onChange={(event) => { if (!canEdit()) return; setTags(event.target.value); current.current = { ...current.current, tags: normalizeTags(event.target.value.split(',')) }; touch(); }} onBlur={() => setTags(current.current.tags.join(', '))} placeholder="Tags, separated by commas" className="w-full rounded border border-panel-border bg-transparent px-2 py-1.5 text-xs outline-none focus:border-accent" /><datalist id="study-tag-suggestions">{knownTags.map((tag) => <option key={tag} value={`${prefix}${tag}`} />)}</datalist><JournalEditor solution entryDate="" title="" blocks={blocks} cards={cards} emptyMessage="Add text, drawings, code, images, videos, or problems while you study." actions={{
      setTitle: () => {}, addBlock: (block) => { update([...current.current.blocks, block]); }, updateBlock: (id, fn) => { update(current.current.blocks.map((block) => block.id === id ? fn(block) : block)); }, removeBlock: (id) => { update(current.current.blocks.filter((block) => block.id !== id)); }, moveBlock: (id, direction) => { const next = [...current.current.blocks], index = next.findIndex((block) => block.id === id), target = index + direction; if (index < 0 || target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; update(next); }, discoverCards: (found) => setCards((before) => ({ ...before, ...Object.fromEntries(found.map((card) => [card.id, card])) })),
    }} /></div>
  </div>;
});
