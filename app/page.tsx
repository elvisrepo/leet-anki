import { cookies } from 'next/headers';
import { ContinueWork } from '@/components/continue-work';
import { getRecentWork } from '@/lib/recent-work';
import Link from 'next/link';
import { ProblemListSelector } from '@/components/problem-list-selector';
import { LIST_COOKIE, resolveProblemList, PROBLEM_LISTS, type ProblemListSlug } from '@/lib/problem-lists';
import { CalendarWidget } from '@/components/calendar';
import { RoadmapGraph } from '@/components/roadmap-graph';
import { Card, Ring } from '@/components/ui';
import { monthOf } from '@/lib/calendar';
import { todayInTz } from '@/lib/dates';
import { getCalendarPayload, getDashboardSummary, getDueProblemCount, getProblemListSummaries, getRoadmap, getSettings } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const list = resolveProblemList(sp.list, (await cookies()).get(LIST_COOKIE)?.value) as ProblemListSlug;
  const listName = PROBLEM_LISTS.find((item) => item.slug === list)!.name;
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const { year, month } = monthOf(today);
  const [summary, roadmap, calendar, listOptions, recentWork, dueProblems] = await Promise.all([
    getDashboardSummary(today, list),
    getRoadmap(today, list),
    getCalendarPayload(today, year, month),
    getProblemListSummaries(),
    getRecentWork(),
    getDueProblemCount(today),
  ]);

  return (
    <div>
      <h1 className="sr-only">Practice roadmap</h1>
      <ContinueWork items={recentWork} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label={`${listName} roadmap`} className="min-w-0">
          <RoadmapGraph key={list} roadmap={roadmap} list={list} />
        </section>
        <aside aria-label="Progress and calendar" className="min-w-0 space-y-6">
          <Card aria-label={`${listName} progress`} className="flex flex-col items-center">
            <Ring value={summary.solved.total} max={summary.totalProblems} size={128} stroke={9}>
              <span className="text-2xl font-semibold text-white">{summary.solved.total}</span>
              <span className="text-[10px] text-muted">of {summary.totalProblems} solved</span>
            </Ring>
            <div className="mt-4 grid w-full grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-sm font-semibold text-emerald-400">{summary.solved.easy}/{summary.difficultyTotals.easy}</div>
                <div className="mt-1 text-[10px] text-muted">Easy</div>
              </div>
              <div>
                <div className="text-sm font-semibold text-amber-400">{summary.solved.medium}/{summary.difficultyTotals.medium}</div>
                <div className="mt-1 text-[10px] text-muted">Medium</div>
              </div>
              <div>
                <div className="text-sm font-semibold text-rose-400">{summary.solved.hard}/{summary.difficultyTotals.hard}</div>
                <div className="mt-1 text-[10px] text-muted">Hard</div>
              </div>
            </div>
            <div className="mt-5 w-full">
              <ProblemListSelector value={list} options={listOptions} />
            </div>
            <Link href="/review" aria-label={`Review queue: ${dueProblems} problem reviews due across all lists`} className="group mt-4 flex min-h-16 w-full items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 transition-colors hover:border-accent/70 hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" /></svg></span>
                <span><span className="block text-sm font-semibold text-white">Problem reviews <span className="ml-1 rounded-md bg-accent/25 px-1.5 py-0.5 text-xs font-semibold text-violet-200">{dueProblems} due</span></span><span className="mt-0.5 block text-[10px] text-slate-400">Across all problem lists · cards reviewed separately</span></span>
              </span>
              <span className="shrink-0 rounded-lg bg-accent-strong px-2.5 py-2 text-xs font-semibold text-white transition-colors group-hover:bg-[#5c4dd7]">Review →</span>
            </Link>
          </Card>
          <Card aria-label="Practice calendar"><CalendarWidget initial={calendar} /></Card>
        </aside>
      </div>
    </div>
  );
}
