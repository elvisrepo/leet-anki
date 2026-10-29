'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { prepareDailyJournal } from '@/app/journal/actions';
import { JournalCalendar } from './journal-browser';
import { NewEntryButton } from './new-entry-button';
import { useKnowledge } from './knowledge-context';
import { useKnowledgeSearch } from './use-knowledge-search';
import { useJournalPreferences } from './use-journal-preferences';
import type { JournalChange } from './journal-events';
import type { KnowledgeDelta } from '@/lib/knowledge-index-model';
import type { JournalEntryListItem } from '@/lib/queries';
import { defaultJournalFilters, filterJournalEntries, journalDayLabel } from '@/lib/journal-workspace';
import { cn } from '@/lib/cn';

function subscribeDesktop(callback: () => void) { const media = matchMedia('(min-width: 1024px)'); media.addEventListener('change', callback); return () => media.removeEventListener('change', callback); }

export function JournalWorkspace({ initialEntries, initialKnowledge, today: initialToday, children }: {
  initialEntries: JournalEntryListItem[]; initialKnowledge: KnowledgeDelta; today: string; children: React.ReactNode;
}) {
  const [today, setToday] = useState(initialToday);
  const [preparedEntries, setPreparedEntries] = useState<JournalEntryListItem[]>([]);
  const [dailyError, setDailyError] = useState('');
  useEffect(() => {
    let alive = true, running = false;
    const prepare = async () => {
      if (running) return;
      running = true;
      try {
        const result = await prepareDailyJournal();
        if (!alive) return;
        if (result.ok) {
          setToday(result.today);
          if (result.entry) {
            const entry = result.entry;
            setPreparedEntries((before) => [...before.filter((row) => row.id !== entry.id), entry]);
          }
          setDailyError('');
        }
        else setDailyError(result.error);
      } catch { if (alive) setDailyError('Could not prepare today’s journal. It will be checked again shortly.'); }
      finally { running = false; }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void prepare(); };
    void prepare();
    const timer = setInterval(onVisible, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const desktop = useSyncExternalStore(subscribeDesktop, () => matchMedia('(min-width: 1024px)').matches, () => false);
  const preferences = useJournalPreferences();
  const { filters, update } = preferences;
  const activeId = /^\/journal\/\d+$/.test(pathname) ? Number(pathname.split('/').at(-1)) : null;
  const [changes, setChanges] = useState<Map<number, JournalChange>>(new Map());
  const knowledge = useKnowledge(initialKnowledge);
  const search = useKnowledgeSearch(filters.query, knowledge.cursor);
  useEffect(() => {
    const change = (event: Event) => {
      const item = (event as CustomEvent<JournalChange>).detail;
      setChanges((before) => { const next = new Map(before); if (item.removed === false) next.delete(item.id); else next.set(item.id, { ...item, patch: { ...before.get(item.id)?.patch, ...item.patch } }); return next; });
    };
    window.addEventListener('journal-entry-changed', change);
    return () => window.removeEventListener('journal-entry-changed', change);
  }, []);
  const entries = useMemo(() => {
    const all = new Map(initialEntries.map((entry) => [entry.id, entry]));
    for (const entry of preparedEntries) if (!all.has(entry.id)) all.set(entry.id, entry);
    return [...all.values()].filter((entry) => !changes.get(entry.id)?.removed)
      .map((entry) => ({ ...entry, ...changes.get(entry.id)?.patch }))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.id - a.id);
  }, [initialEntries, preparedEntries, changes]);
  useEffect(() => {
    if (activeId && activeId !== preferences.selectedId) update({ selectedId: activeId });
    else if (!activeId && pathname === '/journal' && params.get('browse') !== '1' && preferences.selectedId && entries.some((entry) => entry.id === preferences.selectedId)) router.replace(`/journal/${preferences.selectedId}`, { scroll: false });
  }, [activeId, pathname, params, preferences.selectedId, update, router, entries]);
  const visible = useMemo(() => filterJournalEntries(entries, filters, today, search.ids), [entries, filters, today, search.ids]);
  const groups = new Map<string, JournalEntryListItem[]>();
  for (const entry of visible) groups.set(entry.entryDate, [...(groups.get(entry.entryDate) ?? []), entry]);
  const tags = [...new Set(entries.flatMap((entry) => entry.tags))].sort();
  const todayEntry = entries.filter((entry) => entry.entryDate === today).sort((a, b) => a.id - b.id)[0];
  const activeHidden = activeId && !visible.some((entry) => entry.id === activeId);
  const scopeLabels = { all: 'All entries', today: 'Today', pinned: 'Pinned' };
  if (pathname === '/journal/trash') return <>{children}</>;
  return <div className="mx-auto max-w-[1920px] space-y-4 lg:flex lg:h-[calc(100dvh-8rem)] lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0" data-testid="journal-workspace">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold text-white">Journal</h1><p className="mt-1 text-xs text-muted">Your daily writing space. One entry is prepared automatically each day.</p></div><div className="flex flex-wrap items-center gap-2">{todayEntry && <Link href={`/journal/${todayEntry.id}`} className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-accent hover:bg-accent/20">Today’s journal →</Link>}<Link href="/journal/trash" className="rounded-lg border border-panel-border px-3 py-2 text-xs text-muted hover:text-accent">Trash</Link><NewEntryButton today={today} /></div></header>
    {dailyError && <p role="status" className="text-xs text-amber-300">{dailyError}</p>}
    <div className="grid min-w-0 items-start gap-4 lg:min-h-0 lg:flex-1 lg:items-stretch lg:grid-cols-[180px_260px_minmax(0,1fr)] xl:grid-cols-[200px_280px_minmax(0,1fr)]">
      <aside aria-label="Journal filters" className={cn('min-w-0 rounded-xl border border-panel-border bg-panel p-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain', activeId && 'max-lg:hidden')}>
        <details open={desktop} className="space-y-4"><summary className="cursor-pointer text-xs font-medium text-muted lg:pointer-events-none lg:list-none">Browse journal</summary>
          <nav aria-label="Journal views" className="space-y-1">{(['all', 'today', 'pinned'] as const).map((scope) => <button key={scope} type="button" aria-label={scopeLabels[scope]} aria-pressed={filters.scope === scope && !filters.day} onClick={() => update({ scope, day: '' })} className={cn('flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm', filters.scope === scope && !filters.day ? 'bg-accent/15 text-accent' : 'text-slate-300 hover:bg-white/5')}><span>{scopeLabels[scope]}</span><span className="text-[10px] tabular-nums text-muted">{entries.filter((entry) => scope === 'all' || (scope === 'today' ? entry.entryDate === today : entry.pinned)).length}</span></button>)}</nav>
          <div className="border-t border-panel-border pt-3"><div className="mb-2 text-[10px] font-semibold tracking-wider text-muted uppercase">Tags</div><button type="button" aria-pressed={!filters.tag} onClick={() => update({ tag: '' })} className={cn('mb-1 block w-full truncate rounded px-2 py-1.5 text-left text-xs', !filters.tag ? 'text-accent' : 'text-muted')}>All tags</button>{tags.map((tag) => <button type="button" key={tag} aria-pressed={filters.tag === tag} onClick={() => update({ tag: filters.tag === tag ? '' : tag })} className={cn('block w-full truncate rounded px-2 py-1.5 text-left text-xs hover:bg-white/5', filters.tag === tag ? 'bg-accent/10 text-accent' : 'text-slate-300')}>#{tag}</button>)}{!tags.length && <p className="px-2 text-xs leading-relaxed text-muted">Add tags to entries to organize recurring topics.</p>}</div>
          <details className="border-t border-panel-border pt-3"><summary className="cursor-pointer text-xs text-muted">Calendar</summary><div className="mt-3"><JournalCalendar entries={entries} today={today} monthKey={filters.month || today.slice(0, 7)} selected={filters.day || null} onMonth={(month) => update({ month })} onSelect={(day) => update({ day: day ?? '', scope: 'all' })} /></div></details>
        </details>
      </aside>
      <section aria-label="Journal timeline" className={cn('min-w-0 rounded-xl border border-panel-border bg-panel lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden', activeId && 'max-lg:hidden')}>
        <div className="shrink-0 space-y-3 border-b border-panel-border p-3"><label className="block text-[10px] font-semibold tracking-wider text-muted uppercase" htmlFor="journal-search">Search journal</label><input id="journal-search" type="search" value={filters.query} onChange={(event) => update({ query: event.target.value })} placeholder="Titles, content, code, tags…" className="w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent" /><div className="flex items-center justify-between gap-2 text-xs"><h2 className="truncate font-medium text-slate-200">{filters.day ? journalDayLabel(filters.day, today) : scopeLabels[filters.scope]}{filters.tag ? ` · #${filters.tag}` : ''}</h2><span className="shrink-0 text-muted">{visible.length}</span></div>{(filters.query || filters.tag || filters.day || filters.scope !== 'all') && <button type="button" onClick={() => update({ ...defaultJournalFilters, month: filters.month })} className="text-xs text-accent">Clear filters</button>}</div>
        <div className="max-h-[60dvh] space-y-4 overflow-y-auto p-2 lg:max-h-none lg:min-h-0 lg:flex-1 lg:overscroll-contain">
          {search.loading && <p role="status" className="p-2 text-xs text-muted">Searching…</p>}{search.error && <p role="alert" className="p-2 text-xs text-rose-300">Could not search. Change your search to retry.</p>}
          {activeHidden && <p className="rounded-lg bg-accent/5 px-2 py-2 text-[11px] leading-relaxed text-muted">The open entry is outside these filters.</p>}
          {[...groups].map(([date, rows]) => <div key={date}><h3 className="sticky top-0 z-10 bg-panel px-2 py-2 text-[10px] font-semibold tracking-wide text-muted uppercase">{journalDayLabel(date, today)}</h3><div className="space-y-1">{rows.map((entry) => <Link key={entry.id} href={`/journal/${entry.id}`} scroll={false} aria-current={entry.id === activeId ? 'page' : undefined} className={cn('block rounded-lg border p-3 transition-colors', entry.id === activeId ? 'border-accent/40 bg-accent/10' : 'border-transparent hover:bg-white/5')}><div className="flex items-start gap-2"><h4 className="min-w-0 flex-1 break-words text-sm font-medium text-slate-100">{entry.title || 'Untitled entry'}</h4>{entry.pinned && <span aria-label="Pinned" className="text-xs text-accent">◆</span>}</div><p className="mt-1.5 line-clamp-2 break-words text-xs leading-relaxed text-muted">{entry.preview || 'Start writing…'}</p><div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted"><span>{entry.blockCount} block{entry.blockCount === 1 ? '' : 's'}</span>{entry.tags.slice(0, 3).map((tag) => <span key={tag} className="text-accent/80">#{tag}</span>)}{entry.tags.length > 3 && <span>+{entry.tags.length - 3}</span>}</div></Link>)}</div></div>)}
          {!visible.length && !search.loading && !search.error && <div className="p-4 text-sm leading-relaxed text-muted">{entries.length ? 'No entries match these filters.' : 'Your journal starts here. Create an entry to capture what you learn.'}</div>}
        </div>
      </section>
      <section aria-label="Selected journal entry" className={cn('min-w-0 rounded-xl border border-panel-border bg-panel p-4 sm:p-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain', !activeId && 'max-lg:hidden')}>{children}</section>
    </div>
  </div>;
}
