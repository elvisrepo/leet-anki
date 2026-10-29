'use client';
import { useEffect, useState } from 'react';
import { recallDeckOptions } from '@/app/recall/actions';
import { RecallCreateButton } from './create';
import { RecallSession } from './review';
import { RecallLibrary } from './library';
import { RecallTransfer } from './transfer';
import { RECALL_EVENT } from './events';
type Deck = Awaited<ReturnType<typeof recallDeckOptions>>['decks'][number];
export function CardsWorkspace({ initialView = 'decks', initialCard }: { initialView?: string; initialCard?: string }) {
  const [view, setView] = useState(initialView), [deck, setDeck] = useState('');
  const [decks, setDecks] = useState<Deck[]>([]), [error, setError] = useState('');
  useEffect(() => { let live = true; let revision = 0; const load = () => { const current = ++revision; void recallDeckOptions().then((data) => { if (live && current === revision) { setDecks(data.decks); setError(''); } }).catch(() => { if (live) setError('Could not load decks. Reload to try again.'); }); }; load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); }; }, []);
  const study = (name: string) => { setDeck(name); setView('study'); };
  return <div className="mx-auto max-w-6xl space-y-5" data-recall-ui>
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold text-white">Cards</h1><p className="mt-1 text-sm text-muted">Recall what you learn. Your decks, sources, and spaced repetition in one place.</p></div><RecallCreateButton source={{}} label="+ Add card" /></header>
    <nav aria-label="Cards views" className="flex flex-wrap gap-2 border-b border-panel-border pb-3">{['decks', 'study', 'browse', 'transfer'].map((tab) => <button key={tab} type="button" aria-pressed={view === tab} onClick={() => setView(tab)} className={`rounded-lg px-4 py-2 text-sm capitalize ${view === tab ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5'}`}>{tab === 'transfer' ? 'Anki · Import / export' : tab}</button>)}</nav>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {view === 'decks' && <><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">{decks.reduce((n, d) => n + d.total, 0)} cards · {decks.reduce((n, d) => n + d.due, 0)} ready now</p><button onClick={() => study('')} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white">Study all due cards</button></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{decks.map((item) => <article key={item.name} className="space-y-4 rounded-xl border border-panel-border bg-panel p-5"><div><h2 className="break-words text-lg font-medium text-white">{item.name}</h2><p className="mt-1 text-xs text-muted">{item.total} cards · {item.due} ready now</p></div><div className="grid grid-cols-3 gap-2 text-center">{[[item.new, 'New', 'text-sky-300'], [item.learning, 'Learning', 'text-amber-300'], [item.review, 'Due', 'text-emerald-300']].map(([count, label, color]) => <div key={label} className="rounded-lg bg-background p-2"><p className={`text-xl font-semibold ${color}`}>{count}</p><p className="text-[11px] text-muted">{label}</p></div>)}</div><button disabled={!item.due} onClick={() => study(item.name)} className="w-full rounded-lg border border-accent/40 bg-accent/10 py-2 text-sm text-accent disabled:opacity-40">Study now →</button></article>)}</div><p className="text-xs text-muted">New = unstudied cards. Learning includes cards between short review steps. Due = learned cards ready for review. Suspended cards remain in totals.</p></>}
    {view === 'study' && <section className="rounded-xl border border-panel-border bg-panel p-4"><RecallSession key={deck} initialDeck={deck} /></section>}
    {view === 'browse' && <RecallLibrary defaultOpen cardId={initialCard} />}
    {view === 'transfer' && <RecallTransfer defaultOpen />}
  </div>;
}
