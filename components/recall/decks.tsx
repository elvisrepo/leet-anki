'use client';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { createRecallDeck, recallDeckOptions } from '@/app/recall/actions';
import type { RecallSourceInput } from '@/lib/recall';
import { tagsFromText } from '@/lib/recall-decks';
import { recallChanged, RECALL_EVENT } from './events';

export function RecallAddDeckButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  return <>
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => {
        event.currentTarget.focus();
        dialog.current?.showModal();
      }}
      className="cursor-pointer rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/20"
    >
      + Add deck
    </button>
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={() => { form.current?.reset(); setError(''); }}
      className="m-auto w-[min(94vw,420px)] rounded-xl border border-panel-border bg-panel p-5 text-slate-200 shadow-xl backdrop:bg-black/70"
    >
      <form ref={form} className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const name = String(new FormData(event.currentTarget).get('name') ?? '');
        setError('');
        start(async () => {
          try {
            const result = await createRecallDeck(name);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            recallChanged();
            dialog.current?.close();
          } catch {
            setError('Could not create the deck. Try again.');
          }
        });
      }}>
        <h2 id={titleId} className="text-lg font-semibold text-white">Add deck</h2>
        <label className="block text-sm text-muted">
          Deck name
          <input
            name="name"
            autoFocus
            required
            maxLength={120}
            readOnly={pending}
            className="mt-1 w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent"
          />
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={pending} onClick={() => dialog.current?.close()} className="rounded-lg border border-panel-border px-3 py-2 text-sm text-muted hover:text-white disabled:opacity-40">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-40">
            {pending ? 'Creating…' : 'Create deck'}
          </button>
        </div>
      </form>
    </dialog>
  </>;
}

// A newline cannot be part of a saved deck name.
const NEW_DECK_OPTION = '\n';

export function RecallDeckFields({ deck, tags, onDeck, onTags, source, suggest = false }: { deck: string; tags: string; onDeck: (s: string) => void; onTags: (s: string) => void; source?: RecallSourceInput; suggest?: boolean }) {
  const [names, setNames] = useState(['General']);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [enteringName, setEnteringName] = useState(!deck);
  const touched = useRef(false);
  const deckCallback = useRef(onDeck);
  useEffect(() => { deckCallback.current = onDeck; }, [onDeck]);
  const noteId = source?.noteId, studyUnitId = source?.studyUnitId;
  useEffect(() => {
    let live = true;
    void recallDeckOptions({ noteId, studyUnitId }).then((result) => {
      if (!live) return;
      setNames(result.decks.map(({ name }) => name));
      if (suggest && !touched.current) deckCallback.current(result.suggested);
      setStatus('ready');
    }).catch(() => {
      if (live) setStatus('error');
    });
    return () => { live = false; };
  }, [noteId, studyUnitId, suggest]);

  const field = 'mt-1 w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent disabled:opacity-60';
  return <div className="grid gap-3 sm:grid-cols-2">
    <div className="min-w-0 space-y-2">
      <label className="block text-xs text-muted">
        Deck
        <select
          aria-label="Recall deck"
          disabled={status === 'loading'}
          value={status === 'loading' ? '' : enteringName ? NEW_DECK_OPTION : deck}
          onChange={(event) => {
            touched.current = true;
            const value = event.target.value;
            setEnteringName(value === NEW_DECK_OPTION);
            onDeck(value === NEW_DECK_OPTION ? '' : value);
          }}
          className={field}
        >
          {status === 'loading' && <option value="">Loading decks…</option>}
          {!enteringName && deck && !names.includes(deck) && <option value={deck}>{deck}</option>}
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
          <option value={NEW_DECK_OPTION}>New deck…</option>
        </select>
      </label>
      {status === 'error' && <p role="alert" className="text-xs text-rose-300">Could not load decks.</p>}
      {enteringName && <label className="block text-xs text-muted">
        New deck name
        <input autoFocus required maxLength={120} value={deck} onChange={(event) => onDeck(event.target.value)} className={field} />
      </label>}
    </div>
    <label className="text-xs text-muted">
      Tags
      <input aria-label="Recall tags" maxLength={1600} value={tags} onChange={(event) => onTags(event.target.value)} placeholder="replication, consistency" className={field} />
      <span className="text-[10px]">Separate tags with commas or spaces.</span>
    </label>
  </div>;
}
export function RecallDeckSelect({ value, onChange, disabled = false }: { value: string; onChange: (s: string) => void; disabled?: boolean }) {
  const [decks, setDecks] = useState<{ name: string; total: number; due: number }[]>([]);
  useEffect(() => { let live = true, revision = 0; const load = () => { const current = ++revision; void recallDeckOptions().then((r) => { if (live && current === revision) setDecks(r.decks); }).catch(() => {}); }; load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); }; }, []);
  return <label className="flex min-w-0 items-center gap-2 text-xs text-muted">Deck<select aria-label="Filter recall deck" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 max-w-64 rounded-lg border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-200"><option value="">All decks</option>{value && !decks.some((d) => d.name === value) && <option value={value}>{value}</option>}{decks.map((deck) => <option key={deck.name} value={deck.name}>{deck.name} · {deck.due} due / {deck.total}</option>)}</select></label>;
}
export { tagsFromText };
