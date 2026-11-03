import Link from 'next/link';
import { SectionTabs } from '@/components/section-tabs';
import { cookies } from 'next/headers';
import { ProblemListSelector } from '@/components/problem-list-selector';
import { LIST_COOKIE, resolveProblemList, PROBLEM_LISTS } from '@/lib/problem-lists';
import { BacklogChart, PatternMasteryBars, ReviewsChart, SolvedChart } from '@/components/charts';
import { AnalyticsPracticeBreakdown } from '@/components/analytics-practice-breakdown';
import { Card, CardTitle } from '@/components/ui';
import {
  solvedChartWindow,
  analyticsPracticeProblems,
  overdueBacklogSeries,
  patternMastery,
  weeklyReviews,
} from '@/lib/analytics';
import { todayInTz } from '@/lib/dates';
import {
  getAnalyticsRows,
  getAnalyticsProblemProgress,
  getAnalyticsSolvedRows,
  getProblemListSummaries,
  getDashboardSummary,
  getPatternMasteryRows,
  getSettings,
  getTopicSummaries,
} from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Analytics' };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ list?: string; range?: string }> }) {
  const search = await searchParams;
  const list = resolveProblemList(search.list, (await cookies()).get(LIST_COOKIE)?.value);
  const range = search.range === '7' || search.range === '30' || search.range === '90' ? search.range : 'auto';
  const listName = PROBLEM_LISTS.find((item) => item.slug === list)!.name;
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const [attemptRows, topics, summary, masteryRows, solvedHistory, listOptions, problemProgress] = await Promise.all([
    getAnalyticsRows(list, 'dsa'),
    getTopicSummaries(today, list, 'dsa'),
    getDashboardSummary(today, list, 'dsa'),
    getPatternMasteryRows(list, 'dsa'),
    getAnalyticsSolvedRows(appSettings.timezone, list, 'dsa'),
    getProblemListSummaries(),
    getAnalyticsProblemProgress(list, 'dsa'),
  ]);

  const rows = attemptRows.filter((row) => row.studyDate <= today);
  const practiceProblems = analyticsPracticeProblems(problemProgress, rows);
  const weeks = weeklyReviews(rows, today, 12);
  const solved = solvedChartWindow(solvedHistory, today, range);
  const solveDates = [...new Set(solvedHistory.filter(row => row.studyDate <= today).map(row => row.studyDate))];
  const backlog = overdueBacklogSeries(rows, today, 60);
  const mastery = patternMastery(masteryRows);

  const { easy, medium, hard, total } = summary.solved;
  const pct = (n: number) => (total > 0 ? `${(n / total) * 100}%` : '0%');
  const started =
    summary.byStatus.attempted + summary.byStatus.solved + summary.byStatus.mastered;
  const notStarted = summary.totalProblems - started;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Analytics</h1>
        <p className="text-sm text-muted">Coding problem progress and attempt history · {listName} · {today}</p>
      </div>

      <div className="max-w-sm"><ProblemListSelector value={list} options={listOptions} /></div>
      <AnalyticsPracticeBreakdown key={list} problems={practiceProblems} today={today} />
      {rows.length === 0 && (
        <Card>
          <p className="text-sm text-muted">
            No attempts logged yet — these charts fill in as you study and review.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0 lg:col-span-2">
          <CardTitle>Independently solved over time</CardTitle>
          <p className="mb-3 text-xs text-muted">First independent solve per problem · cumulative totals through today</p>
          <div className="mb-4"><SectionTabs label="Solved history range" activeKey={range}>{(['auto','7','30','90'] as const).map(value => <Link key={value} href={`/analytics?list=${encodeURIComponent(list)}&range=${value}`} scroll={false} aria-current={range === value ? 'page' : undefined}>{value === 'auto' ? 'Auto' : `${value} days`}</Link>)}</SectionTabs></div>
          {total === 0 ? <div className="space-y-3 rounded-lg border border-dashed border-panel-border p-5"><p className="text-sm text-muted">No independent solves yet. Solve a problem from scratch and log “Solved it” to start this chart.</p><Link href="/problems" className="inline-block text-sm text-accent">Choose a problem →</Link></div> : range === 'auto' && solveDates.length === 1 ? <div className="space-y-2 rounded-lg border border-panel-border bg-background p-5"><p className="text-lg font-semibold text-emerald-300">{total} independently solved</p><p className="text-sm text-muted">All first solves were recorded on {solveDates[0]}. Your trend will take shape as you solve on more days.</p></div> : <><p className="mb-2 text-xs text-muted">{range === 'auto' ? `Auto · showing ${solved.length} days based on your solve history` : `Last ${range} days · includes earlier solves in the totals`}</p><SolvedChart points={solved} /></> }
        </Card>

        <Card>
          <CardTitle>Attempts per week</CardTitle>
          <p className="mb-3 text-xs text-muted">All logged coding attempts, including first attempts and repeat reviews.</p>
          <ReviewsChart weeks={weeks} />
        </Card>

        <Card>
          <CardTitle>Overdue backlog · 60 days</CardTitle>
          <BacklogChart points={backlog} />
        </Card>

        <Card>
          <CardTitle>Difficulty split</CardTitle>
          <div className="flex flex-wrap items-end gap-4 sm:gap-6">
            <div>
              <div className="text-3xl font-semibold text-emerald-400">{easy}</div>
              <div className="text-xs text-muted">Easy</div>
            </div>
            <div>
              <div className="text-3xl font-semibold text-amber-400">{medium}</div>
              <div className="text-xs text-muted">Medium</div>
            </div>
            <div>
              <div className="text-3xl font-semibold text-rose-400">{hard}</div>
              <div className="text-xs text-muted">Hard</div>
            </div>
            <div className="ml-auto text-right text-xs text-muted">
              <div className="text-base font-medium text-white">{total}</div>
              of {summary.totalProblems} independently solved
            </div>
          </div>
          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-white/5">
            <div className="h-full bg-emerald-500" style={{ width: pct(easy) }} />
            <div className="h-full bg-amber-500" style={{ width: pct(medium) }} />
            <div className="h-full bg-rose-500" style={{ width: pct(hard) }} />
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-3 text-xs text-muted">
            <span>{summary.byStatus.mastered} mastered</span>
            <span>{summary.byStatus.solved} reviewing</span>
            <span>{summary.byStatus.attempted} in progress</span>
            <span>{notStarted} not started</span>
          </div>
        </Card>

        <Card>
          <CardTitle>Per-topic independent solves</CardTitle>
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {topics.filter((t) => t.total > 0).map((t) => {
              const barPct = t.total > 0 ? (t.solved / t.total) * 100 : 0;
              return (
                <div key={t.slug}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate text-slate-200">{t.name}</span>
                    <span className="text-muted tabular-nums">
                      {t.solved}/{t.total}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${barPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardTitle>Pattern mastery</CardTitle>
          <p className="mb-4 -mt-2 text-xs text-muted">
            Average review strength per pattern tag — solved problems ramp 0→100% as the success
            streak reaches 3; mastered count is 100%.
          </p>
          <PatternMasteryBars items={mastery} />
        </Card>
      </div>
    </div>
  );
}
