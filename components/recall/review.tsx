'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gradeRecallCard, loadRecallCards } from '@/app/recall/actions';
import { RECALL_RATINGS, type RecallCard, type RecallRating } from '@/lib/recall';
import { RecallTransfer } from './transfer';
import { RecallDeckSelect } from './decks';
import { RecallLibrary } from './library';
import { RecallSourceLink } from './source-link';
import { recallSourcePosition } from '@/lib/recall-source-label';
import { recallSides } from '@/lib/recall-presentation';
import { RecallContent } from './content';
import { recallChanged } from './events';
const labels = { again: ['Again', 'Could not recall'], hard: ['Hard', 'Difficult to recall'], good: ['Good', 'Recalled correctly'], easy: ['Easy', 'Recalled immediately'] };
export function RecallReview() {
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (new URLSearchParams(location.search).get('section') === 'recall') document.getElementById('recall-review')?.setAttribute('open', ''); }, []);
  return <details onKeyDown={(event) => event.stopPropagation()} id="recall-review" data-recall-ui className="rounded-xl border border-accent/30 bg-panel p-4" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}><summary className="cursor-pointer text-sm font-semibold text-accent">Active recall · Notes &amp; Study</summary>{opened && <><RecallSession /><div className="mt-4"><RecallLibrary /></div><RecallTransfer /></>}</details>;
}
function RecallSession() {
  const [deck, setDeck] = useState('');
  const [queue, setQueue] = useState<RecallCard[]>([]), [loaded, setLoaded] = useState(false), [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [last, setLast] = useState(''), [reviewed, setReviewed] = useState(0);
  const alive = useRef(true), locked = useRef(false);
  const request = useRef<{ id: string; cardId: string; version: number; rating: RecallRating } | null>(null);
  const load = useCallback(async () => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { const rows = await loadRecallCards({ dueOnly: true, deck: deck || undefined }); if (alive.current) { setQueue(rows); setRevealed(false); setLoaded(true); request.current = null; } }
    catch { if (alive.current) setError('Could not load due cards. Try again.'); }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  }, [deck]);
  useEffect(() => { alive.current = true; const timer = setTimeout(() => { void load(); }, 0); return () => { alive.current = false; clearTimeout(timer); }; }, [load]);
  const card = queue[0];
  const rate = async (rating: RecallRating) => {
    if (!card || !revealed || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    if (!request.current || request.current.cardId !== card.id || request.current.rating !== rating) request.current = { id: crypto.randomUUID(), cardId: card.id, version: card.version, rating };
    try {
      const result = await gradeRecallCard(request.current);
      if (!alive.current) return;
      if (!result.ok) { setError(result.error); return; }
      setLast(`Rated ${labels[rating][0]}. Next review: ${new Date(result.due).toLocaleString()}.`);
      setQueue((rows) => rows.filter((row) => row.id !== card.id)); setRevealed(false); setReviewed((n) => n + 1); request.current = null; recallChanged();
    } catch { if (alive.current) setError('Could not confirm the rating. Retry the same rating; it will only count once.'); }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  };
  return <div className="mt-4 space-y-4">
    <RecallDeckSelect value={deck} onChange={setDeck} disabled={busy} />
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>{loaded ? `${queue.length} due in this batch · ${reviewed} reviewed` : 'Loading due cards…'}</span><button disabled={busy} onClick={() => void load()} className="rounded border border-panel-border px-2 py-1 text-accent disabled:opacity-40">Refresh due cards</button></div>
    {last && <p role="status" className="text-xs text-emerald-300">{last}</p>}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {card ? <article key={card.id} className="space-y-4 rounded-xl border border-panel-border p-4 sm:p-5">
      <p className="text-[11px] text-muted">{card.deck} · {card.sourceTitle}{recallSourcePosition(card.source) && ` · ${recallSourcePosition(card.source)}`}</p><div className="text-lg text-white"><RecallContent value={recallSides(card).front} format={card.presentation.format} /></div>
      {!revealed ? <button disabled={busy} type="button" onClick={() => setRevealed(true)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">Reveal answer</button> : <>
        <div aria-label="Recall answer" className="whitespace-pre-wrap break-words rounded-lg bg-background p-4 text-sm leading-relaxed text-slate-200"><RecallContent value={recallSides(card).back} format={card.presentation.format} /></div>
        <p className="text-xs text-muted">How well did you recall the answer before revealing it?</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{RECALL_RATINGS.map((rating) => <button key={rating} disabled={busy} onClick={() => void rate(rating)} className="rounded-lg border border-panel-border px-3 py-2 text-left text-sm text-slate-200 hover:border-accent hover:bg-accent/10 disabled:opacity-40"><span className="block font-semibold">{labels[rating][0]}</span><span className="text-[10px] text-muted">{labels[rating][1]}</span></button>)}</div>
      </>}
      {card.sourceHref ? <RecallSourceLink card={card} newTab className="inline-block text-xs text-accent underline" /> : <p className="text-xs text-muted">{['Standalone recall card', 'Imported card'].includes(card.sourceTitle) ? 'No source link attached.' : 'Original source is unavailable. Your saved question and answer are retained.'}</p>}
    </article> : loaded && <p className="text-sm text-muted">No more cards are due right now. Learning cards rated Again or Hard may return soon—refresh when you are ready.</p>}
    <p className="text-[10px] text-muted">FSRS schedules these cards independently of coding reviews. Each batch contains up to 100 due cards.</p>
  </div>;
}
