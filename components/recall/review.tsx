'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gradeRecallCard, loadRecallCards, undoRecallRating } from '@/app/recall/actions';
import { RECALL_RATINGS, type RecallCard, type RecallRating } from '@/lib/recall';
import Link from 'next/link';
import { RecallDeckSelect } from './decks';
import { RecallSourceLink } from './source-link';
import { recallSourcePosition } from '@/lib/recall-source-label';
import { recallSides } from '@/lib/recall-presentation';
import { RecallContent } from './content';
import { recallChanged } from './events';
const labels = { again: ['Again', 'Could not recall'], hard: ['Hard', 'Difficult to recall'], good: ['Good', 'Recalled correctly'], easy: ['Easy', 'Recalled immediately'] };
export function RecallReview() {
  return <Link href="/cards" className="flex items-center justify-between rounded-xl border border-accent/30 bg-panel p-4 text-sm text-accent"><span>Active recall · Your decks and cards</span><span>Open Cards →</span></Link>;
}
export function RecallSession({ initialDeck = '' }: { initialDeck?: string }) {
  const [deck, setDeck] = useState(initialDeck);
  const [undo, setUndo] = useState<{ reviewId: string; card: RecallCard } | null>(null);
  const [queue, setQueue] = useState<RecallCard[]>([]), [loaded, setLoaded] = useState(false), [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [last, setLast] = useState(''), [reviewed, setReviewed] = useState(0);
  const alive = useRef(true), locked = useRef(false);
  const request = useRef<{ id: string; cardId: string; version: number; rating: RecallRating } | null>(null);
  const load = useCallback(async () => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { const rows = await loadRecallCards({ dueOnly: true, deck: deck || undefined }); if (alive.current) { setQueue(rows); setUndo(null); setRevealed(false); setLoaded(true); request.current = null; } }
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
      setUndo({ reviewId: request.current!.id, card });
      setLast(`Rated ${labels[rating][0]}. Next review: ${new Date(result.due).toLocaleString()}.`);
      setQueue((rows) => rows.filter((row) => row.id !== card.id)); setRevealed(false); setReviewed((n) => n + 1); request.current = null; recallChanged();
    } catch { if (alive.current) setError('Could not confirm the rating. Retry the same rating; it will only count once.'); }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  };
  const undoLast = async () => {
    if (!undo || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { const result = await undoRecallRating({ reviewId: undo.reviewId, cardId: undo.card.id });
      if (!result.ok) { setError(result.error); return; }
      if (result.version !== null) setQueue((rows) => [{ ...undo.card, version: result.version! }, ...rows.filter((row) => row.id !== undo.card.id)]);
      else { locked.current = false; await load(); }
      setUndo(null); setRevealed(false); setReviewed((n) => Math.max(0, n - 1)); setLast('Last rating undone.'); request.current = null; recallChanged();
    } catch { setError('Could not confirm Undo. Try again; it only applies once.'); }
    finally { locked.current = false; setBusy(false); }
  };
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || busy || target?.closest('input,textarea,select,button,a,[contenteditable="true"],dialog')) return;
      if (event.code === 'Space' && card && !revealed) { event.preventDefault(); setRevealed(true); }
      if (revealed && ['1', '2', '3', '4'].includes(event.key)) { event.preventDefault(); void rate(RECALL_RATINGS[Number(event.key) - 1]); }
    };
    window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard);
  });
  return <div className="mt-4 space-y-4">
    <RecallDeckSelect value={deck} onChange={setDeck} disabled={busy} />
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>{loaded ? `${queue.length} due in this batch · ${reviewed} reviewed` : 'Loading due cards…'}</span><button disabled={busy} onClick={() => void load()} className="rounded border border-panel-border px-2 py-1 text-accent disabled:opacity-40">Refresh due cards</button></div>
    {undo && <button type="button" disabled={busy} onClick={() => void undoLast()} className="rounded-lg border border-panel-border px-3 py-2 text-xs text-accent">Undo last rating</button>}
    {last && <p role="status" className="text-xs text-emerald-300">{last}</p>}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {card ? <article key={card.id} className="space-y-4 rounded-xl border border-panel-border p-4 sm:p-5">
      <p className="text-[11px] text-muted">{card.deck} · {card.sourceTitle}{recallSourcePosition(card.source) && ` · ${recallSourcePosition(card.source)}`}</p><div className="text-lg text-white"><RecallContent value={recallSides(card).front} format={card.presentation.format} /></div>
      {!revealed ? <button disabled={busy} type="button" onClick={() => setRevealed(true)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">Reveal answer</button> : <>
        <div aria-label="Recall answer" className="whitespace-pre-wrap break-words rounded-lg bg-background p-4 text-sm leading-relaxed text-slate-200"><RecallContent value={recallSides(card).back} format={card.presentation.format} /></div>
        <p className="text-xs text-muted">How well did you recall the answer before revealing it?</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{RECALL_RATINGS.map((rating) => <button key={rating} disabled={busy} onClick={() => void rate(rating)} className="rounded-lg border border-panel-border px-3 py-2 text-left text-sm text-slate-200 hover:border-accent hover:bg-accent/10 disabled:opacity-40"><span className="block font-semibold">{labels[rating][0]} · {RECALL_RATINGS.indexOf(rating) + 1}</span>{card.intervals?.[rating] && <span className="block text-xs text-accent">{intervalLabel(card.intervals[rating])}</span>}<span className="text-[10px] text-muted">{labels[rating][1]}</span></button>)}</div>
      </>}
      {card.sourceHref ? <RecallSourceLink card={card} newTab className="inline-block text-xs text-accent underline" /> : <p className="text-xs text-muted">{['Standalone recall card', 'Imported card'].includes(card.sourceTitle) ? 'No source link attached.' : 'Original source is unavailable. Your saved question and answer are retained.'}</p>}
    </article> : loaded && <p className="text-sm text-muted">No more cards are due right now. Learning cards rated Again or Hard may return soon—refresh when you are ready.</p>}
    <p className="text-[10px] text-muted">Space to reveal · 1–4 to rate. FSRS schedules these cards independently of coding reviews. Each batch contains up to 100 due cards.</p>
  </div>;
}

function intervalLabel(due: string) { const minutes = Math.max(1, Math.round((new Date(due).getTime() - Date.now()) / 60000)); return minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`; }
