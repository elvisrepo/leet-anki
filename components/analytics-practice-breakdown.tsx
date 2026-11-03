'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import type { AnalyticsPracticeProblem } from '@/lib/analytics';
const outcomes = { independent: 'Independent', hints: 'With hints', solution: 'Viewed solution', fail: 'Failed attempt' };
type Filter = 'all' | 'independent' | 'hints' | 'solution' | 'fail';
export function AnalyticsPracticeBreakdown({ problems, today }: { problems: AnalyticsPracticeProblem[]; today: string }) {
  const [filter, setFilter] = useState<Filter | null>(null), [search, setSearch] = useState('');
  const panel = useId();
  const match = (problem: AnalyticsPracticeProblem, value: Filter) => value === 'all' || problem.bestOutcome === value;
  const metrics = [
    { key: 'all', label: 'Problems practiced', color: 'text-white' },
    { key: 'independent', label: 'Independently solved', color: 'text-emerald-400' },
    { key: 'hints', label: 'With hints', color: 'text-amber-400' },
    { key: 'solution', label: 'Viewed solution', color: 'text-accent' },
  ] as const;
  const selected = metrics.find((metric) => metric.key === filter)?.label ?? 'Failed attempts only';
  const visible = problems.filter((problem) => filter && match(problem, filter) && problem.title.toLowerCase().includes(search.trim().toLowerCase()));
  const failed = problems.filter((problem) => problem.bestOutcome === 'fail').length;
  return <section className="space-y-3" aria-label="Practice outcome breakdown">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{metrics.map((metric) => {
      const count = problems.filter((problem) => match(problem, metric.key)).length;
      return <button key={metric.key} type="button" aria-expanded={filter === metric.key} aria-controls={panel} onClick={() => { setFilter(filter === metric.key ? null : metric.key); setSearch(''); }} className={`cursor-pointer rounded-xl border bg-panel p-3 text-left sm:p-5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent ${filter === metric.key ? 'border-accent bg-accent/5' : 'border-panel-border hover:border-accent/60 hover:bg-accent/5'}`}><span className={`block text-3xl font-semibold ${metric.color}`}>{count}</span><span className="mt-1 block text-xs text-muted">{metric.label}</span><span className="mt-3 flex items-center justify-between text-[11px] text-accent">{filter === metric.key ? 'Hide problems' : 'View problems'}<span aria-hidden="true">{filter === metric.key ? '↑' : '→'}</span></span></button>;
    })}</div>
    <p className="text-xs leading-relaxed text-muted">Independent solves, hints and viewed solutions are tracked separately. Each problem is grouped by its best recorded outcome. {failed > 0 && <button type="button" onClick={() => { setFilter('fail'); setSearch(''); }} className="text-accent underline">{failed} with failed attempts only</button>}</p>
    {filter && <div id={panel} className="space-y-3 rounded-xl border border-panel-border bg-panel p-4 sm:p-5"><header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-sm font-semibold text-white">{selected} <span className="ml-1 font-normal text-muted">{visible.length}</span></h2><button type="button" onClick={() => setFilter(null)} className="rounded-lg border border-panel-border px-2 py-1 text-xs text-muted hover:text-white" aria-label="Close practice breakdown">Close</button></header>
      <input aria-label="Search practiced problems" placeholder="Search these problems…" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm outline-none focus:border-accent sm:max-w-sm" />
      <div className="max-h-[28rem] space-y-2 overflow-y-auto">{visible.map((problem) => <article key={problem.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-panel-border bg-background/40 p-3"><div className="min-w-0 flex-1"><Link href={`/problems/${problem.slug}`} className="break-words text-sm font-medium text-slate-200 hover:text-accent hover:underline">{problem.title}</Link><p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted"><span className="capitalize">{problem.difficulty}</span><span>{problem.bestOutcome ? outcomes[problem.bestOutcome] : 'Practice history unavailable'}</span><span>{problem.loggedAttempts} logged {problem.loggedAttempts === 1 ? 'attempt' : 'attempts'}</span>{problem.lastStudyDate && <span>Last practiced {problem.lastStudyDate}</span>}</p>{problem.nextReviewDate && <p className={`mt-1 text-[11px] ${problem.nextReviewDate < today ? 'text-amber-400' : 'text-muted'}`}>Review {problem.nextReviewDate < today ? 'overdue since' : 'due'} {problem.nextReviewDate}</p>}</div><Link href={`/problems/${problem.slug}/solve`} className="shrink-0 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent hover:bg-accent/20">Practice →</Link></article>)}{!visible.length && <p className="py-5 text-center text-sm text-muted">{search.trim() ? 'No matching problems.' : 'No problems in this group yet.'}</p>}</div>
    </div>}
  </section>;
}
