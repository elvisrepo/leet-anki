'use client';
import { hasPendingRichTextUploads } from '@/lib/pending-rich-text-uploads';
import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { deleteRecallCard, editRecallCard, loadRecallCards } from '@/app/recall/actions';
import type { RecallCard } from '@/lib/recall';
import { RecallDeckFields, RecallDeckSelect, tagsFromText } from './decks';
import dynamic from 'next/dynamic';
import { RecallSourceLink } from './source-link';
import { recallSourcePosition } from '@/lib/recall-source-label';
import { plainToMarkdown } from '@/lib/recall-presentation';
import { clozeNumbers, recallSides } from '@/lib/recall-presentation';
const RecallContent = dynamic(() => import('./content').then((m) => m.RecallContent));
const JournalRichText = dynamic(() => import('../journal-rich-text').then((m) => m.JournalRichText));
import { RECALL_EVENT, recallChanged } from './events';
const button = 'rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-slate-300 hover:border-accent hover:text-accent disabled:opacity-40';
export function RecallLibrary({ noteId, studyResourceId, defaultOpen = false, cardId }: { noteId?: string; studyResourceId?: string; defaultOpen?: boolean; cardId?: string }) {
  const [opened, setOpened] = useState(defaultOpen);
  return <details open={defaultOpen || undefined} data-recall-ui className="rounded-lg border border-panel-border p-3" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}><summary className="cursor-pointer text-xs font-medium text-accent">{noteId ? 'Recall cards for this note' : studyResourceId ? 'Recall cards for this topic / material' : 'Manage all recall cards'}</summary>{opened && <Cards key={noteId ?? studyResourceId} noteId={noteId} studyResourceId={studyResourceId} cardId={cardId} />}</details>;
}
function Cards({ noteId, studyResourceId, cardId }: { noteId?: string; studyResourceId?: string; cardId?: string }) {
  const [deck, setDeck] = useState(''), [tag, setTag] = useState(''), [search, setSearch] = useState('');
  const [cards, setCards] = useState<RecallCard[]>([]), [loaded, setLoaded] = useState(false), [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null), [pending, start] = useTransition();
  useEffect(() => {
    let alive = true, revision = 0;
    const load = () => { const current = ++revision; void loadRecallCards({ cardId, noteId, studyResourceId, deck: deck || undefined, tag: tag.trim().toLowerCase() || undefined, search: search.trim() || undefined }).then((rows) => { if (alive && current === revision) { setCards(rows); setLoaded(true); setError(''); } }).catch(() => { if (alive && current === revision) { setLoaded(true); setError('Could not load recall cards.'); } }); };
    const timer = setTimeout(load, 200); window.addEventListener(RECALL_EVENT, load); return () => { alive = false; clearTimeout(timer); window.removeEventListener(RECALL_EVENT, load); };
  }, [noteId, studyResourceId, cardId, deck, tag, search]);
  return <div className="mt-3 space-y-3">{cardId && <p className="text-xs text-accent">Showing the selected card · <Link href="/cards?view=browse" className="underline">Show all cards</Link></p>}<div className="flex flex-wrap gap-2 text-xs text-muted"><span>{loaded ? `${cards.length} cards` : 'Loading…'}</span><Link href="/cards?view=study" className="text-accent underline">Study ready cards →</Link></div>
    <div className="flex flex-wrap gap-3"><input aria-label="Search card content" placeholder="Search fronts and backs…" maxLength={200} value={search} onChange={(event) => setSearch(event.target.value)} className="min-w-0 rounded border border-panel-border bg-background px-3 py-1.5 text-xs" /><RecallDeckSelect value={deck} onChange={setDeck} /><label className="text-xs text-muted">Tag <input aria-label="Filter recall tag" value={tag} onChange={(e) => setTag(e.target.value)} className="max-w-40 rounded border border-panel-border bg-background px-2 py-1.5 text-xs" /></label></div>
    {error && <p role="alert" className="text-xs text-rose-300">{error} <button className="underline" onClick={recallChanged}>Retry</button></p>}
    {loaded && !error && !cards.length && <p className="text-xs text-muted">Select a passage or use Create recall question to add your first card.</p>}
    {cards.map((card) => <article key={card.id} data-search-card={card.id} className="space-y-2 rounded-lg border border-panel-border p-3">
      {editing === card.id ? <EditCard key={`${card.id}:${card.version}`} card={card} onDone={() => { setEditing(null); recallChanged(); }} /> : <>
        <div className="text-sm text-slate-200"><RecallContent value={recallSides(card).front} format={card.presentation.format} /></div>
        <p className="text-[10px] text-muted">{card.suspended ? 'Suspended' : `Due ${new Date(card.schedule.due).toLocaleString()}`} · {card.schedule.reps} reviews · {card.deck}{recallSourcePosition(card.source) && ` · ${recallSourcePosition(card.source)}`}</p>
        {!!card.tags.length && <p className="text-[11px] text-accent">{card.tags.map((t) => `#${t}`).join(' ')}</p>}
        <details><summary className="cursor-pointer text-xs text-accent">Show answer</summary><div className="mt-2 text-sm text-slate-300"><RecallContent value={recallSides(card).back} format={card.presentation.format} /></div></details>
        <div className="flex flex-wrap gap-2"><button className={button} onClick={() => setEditing(card.id)}>Edit</button><button className={button} disabled={pending} onClick={() => start(async () => { try { const r = await editRecallCard({ id: card.id, version: card.version, question: card.question, answer: card.answer, suspended: !card.suspended }); if (r.ok) recallChanged(); else setError(r.error); } catch { setError('Could not update the card.'); } })}>{card.suspended ? 'Resume reviews' : 'Suspend'}</button><button className={`${button} text-rose-300`} disabled={pending} onClick={() => { if (confirm('Delete this recall card and its review history?')) start(async () => { try { const r = await deleteRecallCard(card.id); if (r.ok) recallChanged(); else setError(r.error); } catch { setError('Could not remove the card.'); } }); }}>Delete</button>{card.sourceHref && <RecallSourceLink card={card} className={button} />}</div>
      </>}
    </article>)}
    {cards.length === 500 && <p className="text-xs text-muted">Showing the first 500 cards for this source.</p>}
  </div>;
}
function EditCard({ card, onDone }: { card: RecallCard; onDone: () => void }) {
  const [cloze, setCloze] = useState(card.presentation.cloze);
  const [deck, setDeck] = useState(card.deck), [tags, setTags] = useState(card.tags.join(', '));
  const [question, setQuestion] = useState(card.presentation.format === 'plain' ? plainToMarkdown(card.question) : card.question), [answer, setAnswer] = useState(card.presentation.format === 'plain' ? plainToMarkdown(card.answer) : card.answer), [error, setError] = useState('');
  const [pending, start] = useTransition();
  return <form className="space-y-2" onKeyDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (hasPendingRichTextUploads()) { setError('Wait for image uploads to finish before saving.'); return; } start(async () => { try { const result = await editRecallCard({ id: card.id, version: card.version, question, answer, suspended: card.suspended, presentation: { format: 'markdown', cloze }, deck, tags: tagsFromText(tags) }); if (result.ok) onDone(); else setError(result.error); } catch { setError('Could not save. Your text is retained.'); } }); }}>
    <RecallDeckFields deck={deck} tags={tags} onDeck={setDeck} onTags={setTags} />
    {cloze && <p className="text-xs text-muted">Cloze c{cloze}. Keep its matching marker. Other cards from this text are edited separately.</p>}
    <label className="block text-xs text-muted">Review mode <select aria-label="Edit card review mode" value={cloze ?? ''} onChange={(e) => setCloze(e.target.value ? Number(e.target.value) : null)} className="rounded border border-panel-border bg-background p-2"><option value="">Basic</option>{[...new Set([...clozeNumbers(question), ...(cloze ? [cloze] : [])])].map((n) => <option key={n} value={n}>Cloze c{n}</option>)}</select></label>
    <div><p className="text-xs text-muted">Front / cloze text</p><JournalRichText label="Card front" value={question} onChange={setQuestion} recallTools /></div>
    <div><p className="text-xs text-muted">Back / extra explanation</p><JournalRichText label="Card back" value={answer} onChange={setAnswer} recallTools /></div>
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
    <div className="flex gap-2"><button type="submit" disabled={pending} className={button}>Save card</button><button type="button" disabled={pending} className={button} onClick={onDone}>Cancel</button></div>
  </form>;
}
