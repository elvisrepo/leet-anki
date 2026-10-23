import { cookies } from 'next/headers';
import { ProblemListSelector } from '@/components/problem-list-selector';
import { LIST_COOKIE, resolveProblemList, PROBLEM_LISTS, type ProblemListSlug } from '@/lib/problem-lists';
import Link from 'next/link';
import { DifficultyBadge } from '@/components/badges';
import { CalendarWidget } from '@/components/calendar';
import { Countdown } from '@/components/countdown';
import { JournalQuickWrite } from '@/components/journal-quick-write';
import { RoadmapGraph } from '@/components/roadmap-graph';
import { Card, CardTitle, EmptyState, Ring } from '@/components/ui';
import { monthOf } from '@/lib/calendar';
import {
  formatDisplay,
  msUntilNextMidnight,
  relativeDayLabel,
  todayInTz,
} from '@/lib/dates';
import {
  getCalendarPayload,
  getDashboardSummary,
  getProblemListSummaries,
  getJournalEntryByDate,
  getRoadmap,
  getSettings,
  getTodayQueue,
} from '@/lib/queries';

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
  const [summary, queue, roadmap, calendar, todayEntry, listOptions] = await Promise.all([
    getDashboardSummary(today, list),
    getTodayQueue(today, appSettings.dailyReviewCap, appSettings.dailyNewTarget, list),
    getRoadmap(today, list),
    getCalendarPayload(today, year, month),
    getJournalEntryByDate(today),
    getProblemListSummaries(),
  ]);

  const previewReviews = queue.reviews.slice(0, 6);
  const remaining = queue.dueCount - previewReviews.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Today</h1>
          <p className="text-sm text-muted">
            {formatDisplay(today)} · {appSettings.timezone}
          </p>
        </div>
        <Card className="px-5 py-3">
          <Countdown
            initialMs={msUntilNextMidnight(appSettings.timezone)}
            label="until the study day rolls over"
          />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <CardTitle className="mb-0">{listName} roadmap</CardTitle>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Not started
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                  In progress
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Complete
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-orange-500" />
                  Overdue reviews
                </span>
              </div>
            </div>
            <RoadmapGraph key={list} roadmap={roadmap} list={list} />
            <p className="mt-2 text-xs text-muted">Click a topic for stats and the next recommended problem.</p>
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <CardTitle className="mb-0">Due reviews · all lists</CardTitle>
              <span className="text-sm text-muted">
                {queue.dueCount} due
                {summary.overdue > 0 ? ` · ${summary.overdue} overdue` : ''}
              </span>
            </div>
            {previewReviews.length === 0 ? (
              <EmptyState>Queue clear — nothing due today.</EmptyState>
            ) : (
              <ul className="divide-y divide-panel-border">
                {previewReviews.map((p) => (
                  <li key={p.problemId}>
                    <Link
                      href={`/problems/${p.slug}`}
                      className="flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-100">
                          {p.title}
                        </div>
                        <div className="text-xs text-muted">{p.topicName}</div>
                      </div>
                      <DifficultyBadge difficulty={p.difficulty} />
                      <span className="w-28 text-right text-xs whitespace-nowrap text-muted">
                        {relativeDayLabel(p.nextReviewDate, today)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {remaining > 0 && (
              <p className="mt-2 text-xs text-muted">+ {remaining} more waiting in the session</p>
            )}
            <Link
              href="/review"
              className="mt-4 block rounded-lg bg-accent px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-[#7a6bf0]"
            >
              Start review session
            </Link>
          </Card>

          <Card>
            <CardTitle>Recommended new problems · {listName}</CardTitle>
            {queue.newProblems.length === 0 ? (
              <EmptyState>All caught up — every problem in this list has been attempted at least once.</EmptyState>
            ) : (
              <ul className="divide-y divide-panel-border">
                {queue.newProblems.map((p) => (
                  <li key={p.problemId}>
                    <Link
                      href={`/problems/${p.slug}`}
                      className="flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-100">
                          {p.title}
                        </div>
                        <div className="text-xs text-muted">{p.topicName}</div>
                      </div>
                      <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">
                        New
                      </span>
                      <DifficultyBadge difficulty={p.difficulty} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="flex flex-col items-center">
            <Ring value={summary.solved.total} max={summary.totalProblems} size={160}>
              <span className="text-3xl font-semibold text-white">{summary.solved.total}</span>
              <span className="text-xs text-muted">of {summary.totalProblems} solved</span>
            </Ring>
            <div className="mt-5 grid w-full grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-semibold text-emerald-400">{summary.solved.easy}/{summary.difficultyTotals.easy}</div>
                <div className="text-xs text-muted">Easy</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-amber-400">{summary.solved.medium}/{summary.difficultyTotals.medium}</div>
                <div className="text-xs text-muted">Medium</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-rose-400">{summary.solved.hard}/{summary.difficultyTotals.hard}</div>
                <div className="text-xs text-muted">Hard</div>
              </div>
            </div>
            <div className="mt-5 w-full">
              <ProblemListSelector value={list} options={listOptions} />
            </div>
          </Card>

          <Card>
            <CardTitle>Streak · all activity</CardTitle>
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="text-4xl font-semibold text-white">
                  {summary.currentStreak}
                  <span className="ml-1 text-base font-normal text-muted">days</span>
                </div>
                <p className="mt-1 text-xs text-muted">Best: {summary.bestStreak} days</p>
              </div>
              <div className="text-right text-xs text-muted">
                <div>{summary.totalAttempts} attempts logged</div>
                <div>{summary.byStatus.mastered} mastered</div>
              </div>
            </div>
          </Card>

          <JournalQuickWrite todayEntryId={todayEntry?.id ?? null} />

          <Card>
            <CalendarWidget initial={calendar} />
          </Card>

          <Card>
            <CardTitle>At a glance · all lists</CardTitle>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Due today</dt>
                <dd className="tabular-nums">{summary.dueToday}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Overdue</dt>
                <dd className={summary.overdue > 0 ? 'text-rose-400' : 'tabular-nums'}>
                  {summary.overdue}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">In progress</dt>
                <dd className="tabular-nums">{summary.byStatus.attempted}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Reviewing</dt>
                <dd className="tabular-nums">{summary.byStatus.solved}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Mastered</dt>
                <dd className="tabular-nums">{summary.byStatus.mastered}</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
