'use client';

import { insertNotebookBlock } from '@/lib/notebook-blocks';

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { saveProblemSolutionNotes } from '@/app/actions';
import { JournalEditor, type JournalEditorActions } from '@/components/journal-editor';
import type { JournalBlock } from '@/lib/journal';
import { DocumentConnections } from './document-connections';
import { notifyKnowledgeChanged } from './knowledge-context';
import type { ProblemCard } from '@/lib/queries';

export type ProblemSolutionHandle = { flush(): Promise<boolean> };
type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/** A problem's own solution document, using the same blocks as the journal. */
export function ProblemSolution({ problemId, initialBlocks, initialCards, saveRef }: {
  saveRef?: Ref<ProblemSolutionHandle>;
  problemId: number;
  initialBlocks: JournalBlock[];
  initialCards: ProblemCard[];
}) {
  const [blocks, setBlocks] = useState(initialBlocks);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const current = useRef(initialBlocks);
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const saving = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Serialize saves: a slower earlier request must never overwrite a newer edit.
  const flush = useCallback(async (): Promise<boolean> => {
    if (saving.current) return saving.current;
    if (revision.current === savedRevision.current) return true;
    const request = (async () => {
      if (mounted.current) setStatus('saving');
      try {
        while (revision.current !== savedRevision.current) {
          const version = revision.current;
          const result = await saveProblemSolutionNotes({ problemId, blocks: current.current });
          if (!result.ok) throw new Error(result.error);
          savedRevision.current = version;
        }
        if (mounted.current) setStatus('saved');
        notifyKnowledgeChanged();
        return true;
      } catch (failure) {
        if (mounted.current) { setError(failure instanceof Error ? failure.message : 'Could not save your solution.'); setStatus('error'); }
        return false;
      }
    })().finally(() => { saving.current = null; });
    saving.current = request;
    return request;
  }, [problemId]);

  useImperativeHandle(saveRef, () => ({ flush }), [flush]);
  useEffect(() => {
    mounted.current = true;
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const onPageHide = () => { void flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      void flush();
    };
  }, [flush]);

  const change = (next: JournalBlock[]) => {
    current.current = next;
    revision.current++;
    setBlocks(next);
    setStatus('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1000);
  };

  const actions: JournalEditorActions = {
    setTitle: () => {},
    insertBlock: (id, position, block) => {
      const next = insertNotebookBlock(current.current, id, position, block);
      if (!next) return false;
      change(next); return true;
    },
    addBlock: (block) => change([...current.current, block]),
    updateBlock: (id, updater) => change(current.current.map((block) => block.id === id ? updater(block) : block)),
    removeBlock: (id) => change(current.current.filter((block) => block.id !== id)),
    moveBlock: (id, direction) => {
      const next = [...current.current];
      const index = next.findIndex((block) => block.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]];
      change(next);
    },
    discoverCards: (discovered) => setCards((previous) => ({ ...previous, ...Object.fromEntries(discovered.map((card) => [card.id, card])) })),
  };

  return (
    <div data-testid="problem-solution" className="min-w-0 space-y-4">
      <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {status === 'idle' && 'Your solution · Autosaves'}
        {status === 'dirty' && 'Unsaved changes…'}
        {status === 'saving' && 'Saving…'}
        {status === 'saved' && 'Saved ✓'}
        {status === 'error' && <>
          <span className="text-rose-300">{error}</span>
          <button type="button" onClick={() => void flush()} className="cursor-pointer text-accent hover:underline">Retry save</button>
        </>}
      </div>
      <JournalEditor solution entryDate="" title="" blocks={blocks} cards={cards} actions={actions} onCommit={flush} />
      <DocumentConnections documentId={`solution:${problemId}`} />
    </div>
  );
}
