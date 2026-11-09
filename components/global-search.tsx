'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SEARCH_KIND_LABELS, searchLocation, type GlobalSearchKind, type GlobalSearchResult } from '@/lib/global-search';
import { cn } from '@/lib/cn';
import { STUDY_REFERENCE_EVENT } from '@/lib/study-reference';
import { lockBodyScroll } from '@/lib/body-scroll-lock';
function Match({ value, query }: { value: string; query: string }) {
  const index = query ? value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase()) : -1;
  return index < 0 ? <>{value}</> : <>{value.slice(0, index)}<mark className="rounded-sm bg-accent/20 text-slate-100">{value.slice(index, index + query.length)}</mark>{value.slice(index + query.length)}</>;
}

export function GlobalSearch() {
  const router = useRouter(), pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [active, setActive] = useState(0), [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<GlobalSearchKind | ''>('');
  const [result, setResult] = useState<{ query: string; items: GlobalSearchResult[]; ready: boolean; error: boolean }>({ query: '', items: [], ready: false, error: false });
  const text = query.trim(), scope = `${kind}:${text}`, current = result.query === scope, loading = open && (!current || !result.ready);
  const items = current && result.ready ? result.items : [];
  const close = () => dialog.current?.close();
  const show = () => {
    if (dialog.current?.open || document.querySelector('dialog[open]')) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery(''); setKind(''); setActive(0); setResult({ query: '', items: [], ready: false, error: false });
    dialog.current?.showModal(); setOpen(true);
    requestAnimationFrame(() => { if (dialog.current?.open) input.current?.focus(); });
  };
  const showRef = useRef(show); useEffect(() => { showRef.current = show; });
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (pathname === '/login' || event.repeat || event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('dialog[open]') && !dialog.current?.open) return;
      event.preventDefault(); if (dialog.current?.open) dialog.current.close(); else showRef.current();
    };
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [pathname]);
  useEffect(() => { dialog.current?.close(); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const changed = () => setAttempt((before) => before + 1);
    window.addEventListener('knowledge-changed', changed);
    window.addEventListener('leetanki:recall', changed); window.addEventListener('leetanki:mistakes', changed);
    return () => { unlock(); for (const name of ['knowledge-changed', 'leetanki:recall', 'leetanki:mistakes']) window.removeEventListener(name, changed); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/knowledge/search?details=1&q=${encodeURIComponent(text)}${kind ? `&kind=${kind}` : ''}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Search failed');
        const matches = await response.json() as GlobalSearchResult[];
        if (!controller.signal.aborted) { setResult({ query: scope, items: matches, ready: true, error: false }); setActive(0); }
      } catch { if (!controller.signal.aborted) setResult({ query: scope, items: [], ready: true, error: true }); }
    }, text ? 150 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, text, kind, scope, attempt]);
  useEffect(() => { if (open) document.getElementById(`global-search-result-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, result, open]);
  const choose = (item?: GlobalSearchResult) => {
    if (!item) return;
    const preview = item.kind === 'study' && !window.dispatchEvent(new CustomEvent(STUDY_REFERENCE_EVENT, { cancelable: true, detail: { ...item, query: text } }));
    close();
    if (preview) return;
    const target = new URL(item.href, location.origin); const same = target.href === location.href;
    router.push(item.href); if (same) setTimeout(() => window.dispatchEvent(new Event('global-search-navigate')), 0);
  };
  if (pathname === '/login') return null;
  return <>
    <button type="button" aria-label="Search everything" aria-keyshortcuts="Control+k Meta+k" aria-haspopup="dialog" aria-controls="global-search" aria-expanded={open} onClick={(event) => { event.currentTarget.focus(); show(); }} className="ml-auto flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-panel-border px-2.5 text-xs text-muted hover:border-accent/50 hover:text-white md:ml-2">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg><span className="md:sr-only lg:not-sr-only">Search</span><kbd className="hidden text-[10px] text-muted lg:inline">Ctrl / ⌘ K</kbd>
    </button>
    <dialog ref={dialog} id="global-search" aria-labelledby="global-search-title" onCancel={(event) => { event.preventDefault(); close(); }} onClose={() => { setOpen(false); if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true }); }} onClick={(event) => { if (event.target !== event.currentTarget) return; const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close(); }} onKeyDown={(event) => {
      if (event.key !== 'Tab') return;
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('input, select, button:not([disabled]):not([tabindex="-1"])')];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }} className="fixed inset-x-0 top-[10dvh] bottom-auto mx-auto my-0 w-[min(94vw,640px)] max-w-none overflow-hidden rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/70">
      <div className="flex max-h-[min(80dvh,640px)] min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-4"><h2 id="global-search-title" className="text-sm font-semibold text-white">Search everything</h2><button type="button" aria-label="Close search" onClick={close} className="order-last rounded px-2 py-1 text-muted hover:bg-white/5">×</button></div>
        <div className="shrink-0 border-b border-panel-border px-4 pb-3 pt-2"><input ref={input} role="combobox" aria-label="Search saved content" aria-controls="global-search-results" aria-expanded={open} aria-autocomplete="list" aria-activedescendant={items[active] ? `global-search-result-${active}` : undefined} autoComplete="off" maxLength={2000} value={query} placeholder="Search titles, content, code, or tags…" onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (items.length) setActive((before) => (before + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); }
          else if (event.key === 'Enter') { event.preventDefault(); choose(items[active]); }
        }} className="w-full rounded-lg border border-panel-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent" /><div className="mt-2 flex items-center justify-between gap-2"><span className="text-[11px] text-muted">Notes, learning, and practice</span><select aria-label="Filter search type" value={kind} onChange={(event) => { setKind(event.target.value as GlobalSearchKind | ''); setActive(0); }} className="min-w-0 rounded-md border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-300 outline-none focus:border-accent"><option value="">All types</option>{Object.entries(SEARCH_KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          <p role="status" className="px-2 py-1 text-[11px] text-muted">{loading ? 'Searching…' : result.error ? 'Search unavailable' : text ? `${items.length} ${items.length === 1 ? 'result' : 'results'}${items.length === 20 ? ' · refine your search for more' : ''}` : 'Recently edited · start typing to search'}</p>
          {!loading && result.error && <div role="alert" className="space-y-2 p-3 text-xs text-rose-300"><p>Could not search. Check your connection and try again.</p><button type="button" onClick={() => { setResult((before) => ({ ...before, ready: false })); setAttempt((before) => before + 1); input.current?.focus(); }} className="rounded border border-current px-2 py-1">Retry search</button></div>}
          <div id="global-search-results" role="listbox" aria-label="Search results">{items.map((item, index) => <button key={item.id} id={`global-search-result-${index}`} type="button" role="option" tabIndex={-1} aria-selected={index === active} onPointerMove={() => setActive(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(item)} className={cn('block w-full min-w-0 rounded-lg px-3 py-3 text-left outline-none', index === active ? 'bg-accent/15 ring-1 ring-inset ring-accent/30' : 'hover:bg-white/5')}>
            <span className="flex items-start gap-2"><span className="min-w-0 flex-1 break-words text-sm font-medium text-white"><Match value={item.title} query={text} /></span><span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-accent">{SEARCH_KIND_LABELS[item.kind]}</span></span><span className="mt-1 block truncate text-[11px] text-muted">{searchLocation(item)}{item.tags.length ? ` · ${item.tags.slice(0, 3).map((tag) => `#${tag}`).join(' ')}` : ''}</span>{item.snippet && <span className="mt-1.5 line-clamp-2 break-words text-xs leading-relaxed text-muted"><Match value={item.snippet} query={text} /></span>}
          </button>)}</div>
          {!loading && !result.error && !items.length && <p className="px-3 py-6 text-center text-sm text-muted">{text ? 'No results. Try another title, phrase, tag, or type.' : 'Your saved notes, cards, study, and practice work will appear here.'}</p>}
        </div>
        <p className="shrink-0 border-t border-panel-border px-4 py-2 text-[10px] text-muted">↑ ↓ Navigate · Enter {pathname.endsWith('/solve') && items[active]?.kind === 'study' ? 'Preview notes' : 'Open'} · Esc Close · Items in Trash are excluded</p>
      </div>
    </dialog>
  </>;
}
