'use client';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { saveStudyNote } from '@/app/study/actions';
import { JournalEditor } from '../journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from '../knowledge-context';
import type { JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';
import type { StudyUnit } from '@/lib/study';
export interface StudyNotesHandle { append: (block: JournalBlock) => void; flush: () => Promise<boolean> }
export const StudyNotes = forwardRef<StudyNotesHandle, { unit: StudyUnit; initialCards: ProblemCard[]; onBlocks: (id: string, blocks: JournalBlock[]) => void }>(function StudyNotes({ unit, initialCards, onBlocks }, ref) {
  const [blocks, setBlocks] = useState(unit.blocks), [tags, setTags] = useState(unit.tags.join(', ')), [status, setStatus] = useState('Autosaves'), [error, setError] = useState('');
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const current = useRef({ blocks: unit.blocks, tags: unit.tags }), revision = useRef(0), saved = useRef(0), pending = useRef<Promise<boolean> | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), mounted = useRef(false);
  const { documents } = useKnowledge();
  const flush = useCallback((): Promise<boolean> => {
    if (pending.current) return pending.current;
    if (saved.current === revision.current) return Promise.resolve(true);
    pending.current = (async () => {
      if (mounted.current) setStatus('Saving…');
      while (saved.current !== revision.current) { const version = revision.current; const result = await saveStudyNote({ id: unit.id, ...current.current }); if (!result.ok) { if (mounted.current) { setStatus('Save failed'); setError(result.error); } return false; } saved.current = version; }
      if (mounted.current) { setStatus('Saved ✓'); setError(''); } notifyKnowledgeChanged(); return true;
    })().catch(() => { if (mounted.current) { setStatus('Save failed'); setError('Could not save notes. Try again.'); } return false; }).finally(() => { pending.current = null; }); return pending.current;
  }, [unit.id]);
  useEffect(() => { mounted.current = true; const hide = () => { if (document.visibilityState === 'hidden') void flush(); }; document.addEventListener('visibilitychange', hide); return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); document.removeEventListener('visibilitychange', hide); void flush(); }; }, [flush]);
  const touch = () => { revision.current++; setStatus('Unsaved changes…'); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900); };
  const update = (next: JournalBlock[]) => { current.current = { ...current.current, blocks: next }; setBlocks(next); onBlocks(unit.id, next); touch(); };
  useImperativeHandle(ref, () => ({ append: (block) => update([...current.current.blocks, block]), flush }));
  const knownTags = [...new Set(documents.flatMap((document) => document.tags))].sort(), prefix = tags.includes(',') ? tags.slice(0, tags.lastIndexOf(',') + 1) + ' ' : '';
  return <div data-testid="study-notes" className="min-w-0 space-y-4"><div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-white">Notes · {unit.title}</h2><span role="status" className="text-[10px] text-muted">{status}</span></div><input aria-label="Study note tags" list="study-tag-suggestions" value={tags} onChange={(event) => { setTags(event.target.value); current.current = { ...current.current, tags: event.target.value.split(',') }; touch(); }} placeholder="Tags, separated by commas" className="w-full rounded border border-panel-border bg-transparent px-2 py-1.5 text-xs outline-none focus:border-accent" /><datalist id="study-tag-suggestions">{knownTags.map((tag) => <option key={tag} value={`${prefix}${tag}`} />)}</datalist>{error && <p role="alert" className="text-xs text-rose-300">{error} <button type="button" onClick={() => void flush()} className="underline">Retry save</button></p>}<JournalEditor solution entryDate="" title="" blocks={blocks} cards={cards} emptyMessage="Add text, drawings, code, images, videos, or problems while you study." actions={{
    setTitle: () => {}, addBlock: (block) => update([...current.current.blocks, block]), updateBlock: (id, fn) => update(current.current.blocks.map((block) => block.id === id ? fn(block) : block)), removeBlock: (id) => update(current.current.blocks.filter((block) => block.id !== id)), moveBlock: (id, direction) => { const next = [...current.current.blocks], index = next.findIndex((block) => block.id === id), target = index + direction; if (index < 0 || target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; update(next); }, discoverCards: (found) => setCards((before) => ({ ...before, ...Object.fromEntries(found.map((card) => [card.id, card])) })),
  }} /></div>;
});
