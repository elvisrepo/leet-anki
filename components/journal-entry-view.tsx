'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteEntry, saveEntry } from '@/app/actions';
import { JournalEditor } from '@/components/journal-editor';
import { JournalReader } from '@/components/journal-reader';
import { formatDisplay } from '@/lib/dates';
import type { JournalBlock } from '@/lib/journal';
import type { JournalEntry, ProblemCard } from '@/lib/queries';

type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export function JournalEntryView({
  entry,
  cards: initialCards,
}: {
  entry: JournalEntry;
  cards: ProblemCard[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'read' | 'edit'>(entry.blocks.length === 0 ? 'edit' : 'read');
  const [title, setTitle] = useState(entry.title ?? '');
  const [blocks, setBlocks] = useState<JournalBlock[]>(entry.blocks);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() =>
    Object.fromEntries(initialCards.map((card) => [card.id, card])),
  );
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [deleting, startDelete] = useTransition();

  const blocksRef = useRef(blocks);
  const titleRef = useRef(title);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);
  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const flush = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setStatus('saving');
    void saveEntry({
      id: entry.id,
      title: titleRef.current.trim() ? titleRef.current : null,
      blocks: blocksRef.current,
    }).then((res) => setStatus(res.ok ? 'saved' : 'error'));
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const touch = () => {
    dirtyRef.current = true;
    setStatus('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 1500);
  };

  const actions = {
    setTitle: (next: string) => {
      setTitle(next);
      touch();
    },
    addBlock: (block: JournalBlock) => {
      setBlocks((prev) => [...prev, block]);
      touch();
    },
    updateBlock: (id: string, updater: (block: JournalBlock) => JournalBlock) => {
      setBlocks((prev) => prev.map((b) => (b.id === id ? updater(b) : b)));
      touch();
    },
    removeBlock: (id: string) => {
      setBlocks((prev) => prev.filter((b) => b.id !== id));
      touch();
    },
    moveBlock: (id: string, dir: -1 | 1) => {
      setBlocks((prev) => {
        const index = prev.findIndex((b) => b.id === id);
        const target = index + dir;
        if (index < 0 || target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
      touch();
    },
    discoverCards: (discovered: ProblemCard[]) => {
      setCards((prev) => {
        const next = { ...prev };
        for (const card of discovered) next[card.id] = card;
        return next;
      });
    },
  };

  const onDelete = () => {
    if (!window.confirm('Delete this journal entry? This cannot be undone.')) return;
    startDelete(async () => {
      await deleteEntry(entry.id);
      router.push('/journal');
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/journal" className="text-xs text-muted hover:text-slate-200">
          ← Journal
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-muted">
            {status === 'idle' && (mode === 'read' ? '' : 'Autosaves')}
            {status === 'dirty' && 'Unsaved changes…'}
            {status === 'saving' && 'Saving…'}
            {status === 'saved' && 'Saved ✓'}
            {status === 'error' && <span className="text-rose-400">Save failed — edit to retry</span>}
          </span>
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'read' ? 'edit' : 'read'))}
            className="cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
          >
            {mode === 'read' ? 'Edit' : 'Done'}
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="cursor-pointer rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      {mode === 'read' ? (
        <div className="space-y-4">
          {title && <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>}
          <p className="text-xs text-muted">{formatDisplay(entry.entryDate)}</p>
          <JournalReader blocks={blocks} cards={cards} />
        </div>
      ) : (
        <JournalEditor
          entryDate={entry.entryDate}
          title={title}
          blocks={blocks}
          cards={cards}
          actions={actions}
        />
      )}
    </div>
  );
}
