'use client';
import { useEffect, useState } from 'react';
import { recallDeckOptions } from '@/app/recall/actions';
import { RecallCreateButton } from './create';
import { RecallAddDeckButton } from './decks';
import { RecallSession } from './review';
import { RecallLibrary } from './library';
import { RecallTransfer } from './transfer';
import { SectionTabs } from '../section-tabs';
import { RECALL_EVENT } from './events';
type Deck = Awaited<ReturnType<typeof recallDeckOptions>>['decks'][number];
export function CardsWorkspace({ initialView = 'decks', initialCard }: { initialView?: string; initialCard?: string }) {
  const [view, setView] = useState(initialView), [deck, setDeck] = useState('');
  const [decks, setDecks] = useState<Deck[]>([]), [error, setError] = useState('');
  useEffect(() => { let live = true; let revision = 0; const load = () => { const current = ++revision; void recallDeckOptions().then((data) => { if (live && current === revision) { setDecks(data.decks); setError(''); } }).catch(() => { if (live && current === revision) setError('Could not load decks. Reload to try again.'); }); }; load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); }; }, []);
  const study = (name: string) => { setDeck(name); setView('study'); };
  const readyCount = decks.reduce((total, item) => total + item.due, 0);
  const cardCount = decks.reduce((total, item) => total + item.total, 0);
  return <div className="page-centered space-y-6" data-recall-ui>
    <header className="page-header"><div><h1 className="page-title">Cards</h1><p className="mt-1 text-sm text-muted">Recall what you learn. Your decks, sources, and spaced repetition in one place.</p></div><RecallCreateButton source={{}} label="+ Add card" /></header>
    <SectionTabs label="Cards views" activeKey={view} variant="underline">{['decks', 'study', 'browse', 'transfer'].map((tab) => <button key={tab} type="button" aria-pressed={view === tab} onClick={() => setView(tab)}>{tab === 'transfer' ? 'Anki · Import / export' : tab[0].toUpperCase() + tab.slice(1)}</button>)}</SectionTabs>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {view === 'decks' && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{cardCount} {cardCount === 1 ? 'card' : 'cards'} · {readyCount} ready now</p>
        <div className="flex flex-wrap items-center gap-2">
          <RecallAddDeckButton />
          <button type="button" disabled={!readyCount} onClick={() => study('')} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
            {readyCount ? `Study ${readyCount} ${readyCount === 1 ? 'card' : 'cards'}` : 'Study ready cards'}
          </button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {decks.map((item) => <article key={item.name} className="space-y-4 rounded-xl border border-panel-border bg-panel p-5">
          <div>
            <h2 className="break-words text-lg font-medium text-white">{item.name}</h2>
            <p className="mt-1 text-xs text-muted">{item.total} {item.total === 1 ? 'card' : 'cards'} · {item.due} ready now</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              [item.new, 'New', 'text-sky-300'],
              [item.learning, 'Learning', 'text-amber-300'],
              [item.review, 'Review due', 'text-emerald-300'],
            ].map(([count, label, color]) => <div key={label} className="rounded-lg bg-background p-2">
              <p className={`text-xl font-semibold ${color}`}>{count}</p>
              <p className="text-[11px] text-muted">{label}</p>
            </div>)}
          </div>
          <button type="button" disabled={!item.due} onClick={() => study(item.name)} className="w-full rounded-lg border border-accent/40 bg-accent/10 py-2 text-sm text-accent disabled:opacity-40">Study now →</button>
        </article>)}
      </div>
      <p className="text-xs text-muted">Ready now includes new cards and any learning or review cards you can study now. Review due counts previously learned cards scheduled for review. Total cards include suspended cards.</p>
    </>}
    {view === 'study' && <section className="rounded-xl border border-panel-border bg-panel p-4"><RecallSession key={deck} initialDeck={deck} /></section>}
    {view === 'browse' && <RecallLibrary defaultOpen cardId={initialCard} />}
    {view === 'transfer' && <RecallTransfer defaultOpen />}
  </div>;
}
