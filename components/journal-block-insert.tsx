'use client';

import { useEffect, useRef, useState } from 'react';
import { searchProblemsForLink, uploadJournalAsset } from '@/app/actions';
import { cn } from '@/lib/cn';
import { MAX_IMAGE_BYTES, newBoardBlock, newCodeBlock, newEmbedBlock, newImageBlock, newProblemBlock, newTextBlock, parseEmbed, type JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

const choices = [
  { type: 'code', label: 'Code' }, { type: 'text', label: 'Rich text' }, { type: 'board', label: 'Drawing' },
  { type: 'image', label: 'Image' }, { type: 'problem', label: 'Problem' }, { type: 'embed', label: 'Video' },
] as const;
type Choice = typeof choices[number]['type'];
export function JournalBlockInsert({ position, onInsert }: {
  position: 'before' | 'after'; onInsert: (block: JournalBlock, cards?: ProblemCard[]) => void;
}) {
  const [picker, setPicker] = useState<'choose' | 'problem' | 'embed' | null>(null);
  const [query, setQuery] = useState(''), [results, setResults] = useState<ProblemCard[]>([]), [searching, setSearching] = useState(false);
  const [url, setUrl] = useState(''), [error, setError] = useState(''), [uploading, setUploading] = useState(false);
  const open = picker !== null;
  const operation = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null), imageInput = useRef<HTMLInputElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current, previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, [open]);
  useEffect(() => {
    if (picker !== 'problem' || query.trim().length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchProblemsForLink(query.trim()).then((cards) => { if (current) setResults(cards); }).catch(() => { if (current) setError('Could not search problems. Try again.'); }).finally(() => { if (current) setSearching(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query, picker]);
  const close = () => { operation.current++; setUploading(false); setPicker(null); setError(''); setQuery(''); setResults([]); setSearching(false); setUrl(''); };
  const insert = (block: JournalBlock, cards?: ProblemCard[]) => { onInsert(block, cards); close(); };
  const choose = (type: Choice) => {
    setError('');
    if (type === 'text') insert(newTextBlock());
    else if (type === 'code') insert(newCodeBlock());
    else if (type === 'board') insert(newBoardBlock());
    else if (type === 'image') imageInput.current?.click();
    else setPicker(type);
  };
  const upload = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) { setError('Images must be 5 MB or smaller.'); setPicker('choose'); return; }
    const token = ++operation.current;
    setUploading(true); setError('');
    try {
      const data = new FormData(); data.set('file', file);
      const result = await uploadJournalAsset(data);
      if (!alive.current || operation.current !== token) return;
      if (result.ok) insert(newImageBlock(result.assetId));
      else { setError(result.error); setPicker('choose'); }
    } catch { if (alive.current && operation.current === token) { setError('Could not upload the image. Try again.'); setPicker('choose'); } }
    finally { if (alive.current && operation.current === token) setUploading(false); }
  };
  const filePicker = <input ref={imageInput} aria-label={`Choose image to insert ${position}`} type="file" accept="image/*" className="hidden" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} />;
  const pill = 'cursor-pointer rounded-full border border-panel-border bg-background px-2.5 py-1 text-[11px] font-medium text-accent shadow-sm transition-colors hover:border-accent hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
  return <>
    <div data-journal-insert-actions={position} role="group" aria-label={`Insert block ${position}`} className={cn(
      'pointer-events-none absolute inset-x-0 z-20 flex h-8 items-center gap-2 opacity-0 transition-opacity group-hover/block:opacity-100 group-focus-within/block:opacity-100 group-data-[selected=true]/block:opacity-100', position === 'before' ? '-top-4' : '-bottom-4',
    )} onDoubleClick={(event) => event.stopPropagation()}>
      <span aria-hidden="true" className="h-px min-w-0 flex-1 bg-panel-border" />
      <div className="pointer-events-none hidden shrink-0 items-center gap-1.5 group-hover/block:pointer-events-auto group-focus-within/block:pointer-events-auto group-data-[selected=true]/block:pointer-events-auto sm:flex">
        {choices.map((choice) => <button key={choice.type} type="button" aria-label={`Insert ${choice.label.toLowerCase()} block ${position}`} disabled={uploading} onClick={() => choose(choice.type)} className={pill}>+ {choice.type === 'image' && uploading ? 'Uploading…' : choice.label}</button>)}
      </div>
      <button type="button" onClick={() => setPicker('choose')} aria-label={`Choose block to insert ${position}`} className={`${pill} pointer-events-none group-hover/block:pointer-events-auto group-focus-within/block:pointer-events-auto group-data-[selected=true]/block:pointer-events-auto sm:hidden`}>+ Add block</button>
      <span aria-hidden="true" className="h-px min-w-0 flex-1 bg-panel-border" />
    </div>
    {!picker && filePicker}
    {picker && <dialog ref={dialog} data-journal-insert-actions="picker" aria-label={`Add block ${position}`} onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }} onDoubleClick={(event) => event.stopPropagation()} className="pointer-events-auto fixed inset-0 m-auto max-h-[85dvh] w-[min(480px,calc(100vw-32px))] overflow-auto rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/65">
      <header className="flex items-center justify-between border-b border-panel-border p-4"><h2 className="text-sm font-semibold text-white">Add a block {position === 'before' ? 'above' : 'below'}</h2><button type="button" onClick={close} aria-label="Close block picker" className="rounded px-2 py-1 text-muted hover:bg-white/5">×</button></header>
      <div className="space-y-4 p-4">{picker === 'choose' && <div className="grid grid-cols-2 gap-2">{choices.map((choice) => <button key={choice.type} type="button" disabled={uploading} onClick={() => choose(choice.type)} className="rounded-lg border border-panel-border px-4 py-3 text-left text-sm hover:border-accent hover:text-accent disabled:opacity-50">+ {choice.label}</button>)}</div>}
        {picker === 'embed' && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!parseEmbed(url.trim())) { setError('Enter a supported YouTube or Vimeo link.'); return; } insert(newEmbedBlock(url.trim())); }}><label className="block space-y-2 text-xs text-muted">YouTube or Vimeo URL<input autoFocus required value={url} onChange={(event) => { setUrl(event.target.value); setError(''); }} placeholder="https://www.youtube.com/watch?v=…" className="w-full rounded-lg border border-panel-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent" /></label><button className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">Insert video</button></form>}
        {picker === 'problem' && <div className="space-y-3"><label className="block space-y-2 text-xs text-muted">Find a problem<input autoFocus type="search" value={query} onChange={(event) => { setQuery(event.target.value); setResults([]); setError(''); setSearching(event.target.value.trim().length >= 2); }} placeholder="Search by title or pattern…" className="w-full rounded-lg border border-panel-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent" /></label>{searching && <p role="status" className="text-xs text-muted">Searching…</p>}<div className="max-h-72 space-y-2 overflow-y-auto">{results.map((card) => <button key={card.id} type="button" onClick={() => insert(newProblemBlock(card.id), [card])} className="flex w-full items-center justify-between gap-3 rounded-lg border border-panel-border p-3 text-left text-sm hover:border-accent"><span>{card.title}</span><span className="text-xs text-muted">{card.difficulty}</span></button>)}</div>{!searching && query.trim().length >= 2 && !results.length && <p className="text-xs text-muted">No matching problems.</p>}</div>}
        {uploading && <p role="status" className="text-xs text-muted">Uploading image…</p>}{error && <p role="alert" className="text-xs text-rose-300">{error}</p>}{filePicker}
      </div>
    </dialog>}
  </>;
}
