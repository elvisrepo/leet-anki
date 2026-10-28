'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { recallDeckOptions } from '@/app/recall/actions';
import type { RecallSourceInput } from '@/lib/recall';
import { tagsFromText } from '@/lib/recall-decks';
import { RECALL_EVENT } from './events';
export function RecallDeckFields({ deck, tags, onDeck, onTags, source, suggest = false }: { deck: string; tags: string; onDeck: (s: string) => void; onTags: (s: string) => void; source?: RecallSourceInput; suggest?: boolean }) {
  const [names, setNames] = useState<string[]>([]), touched = useRef(false), id = useId();
  const callbacks = useRef({ onDeck }); useEffect(() => { callbacks.current = { onDeck }; }, [onDeck]);
  const noteId = source?.noteId, studyUnitId = source?.studyUnitId;
  useEffect(() => { let live = true; void recallDeckOptions({ noteId, studyUnitId }).then((result) => { if (!live) return; setNames(result.decks.map((d) => d.name)); if (suggest && !touched.current) callbacks.current.onDeck(result.suggested); }).catch(() => {}); return () => { live = false; }; }, [noteId, studyUnitId, suggest]);
  const field = 'mt-1 w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm outline-none focus:border-accent';
  return <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-muted">Deck<input aria-label="Recall deck" list={id} required maxLength={120} value={deck} onChange={(e) => { touched.current = true; onDeck(e.target.value); }} className={field} /><datalist id={id}>{names.map((name) => <option key={name} value={name} />)}</datalist></label><label className="text-xs text-muted">Tags<input aria-label="Recall tags" maxLength={1600} value={tags} onChange={(e) => onTags(e.target.value)} placeholder="replication, consistency" className={field} /><span className="text-[10px]">Separate tags with commas or spaces.</span></label></div>;
}
export function RecallDeckSelect({ value, onChange, disabled = false }: { value: string; onChange: (s: string) => void; disabled?: boolean }) {
  const [decks, setDecks] = useState<{ name: string; total: number; due: number }[]>([]);
  useEffect(() => { let live = true, revision = 0; const load = () => { const current = ++revision; void recallDeckOptions().then((r) => { if (live && current === revision) setDecks(r.decks); }).catch(() => {}); }; load(); window.addEventListener(RECALL_EVENT, load); return () => { live = false; window.removeEventListener(RECALL_EVENT, load); }; }, []);
  return <label className="flex min-w-0 items-center gap-2 text-xs text-muted">Deck<select aria-label="Filter recall deck" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 max-w-64 rounded-lg border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-200"><option value="">All decks</option>{value && !decks.some((d) => d.name === value) && <option value={value}>{value}</option>}{decks.map((deck) => <option key={deck.name} value={deck.name}>{deck.name} · {deck.due} due / {deck.total}</option>)}</select></label>;
}
export { tagsFromText };
