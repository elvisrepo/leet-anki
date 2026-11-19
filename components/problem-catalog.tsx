import { cookies } from 'next/headers';
import { ProblemListSelector } from '@/components/problem-list-selector';
import { PracticeNav } from '@/components/practice-nav';
import { LIST_COOKIE, resolveProblemList } from '@/lib/problem-lists';
import Link from 'next/link';
import { DifficultyBadge, PremiumBadge, StatusBadge } from '@/components/badges';
import { Button, Card, EmptyState } from '@/components/ui';
import { relativeDayLabel, todayInTz } from '@/lib/dates';
import {
  getProblemsWithProgress,
  getProblemListSummaries,
  getSettings,
  getTopicSummaries,
  type ProblemFilters,
} from '@/lib/queries';
import type { Difficulty, Status } from '@/lib/db/schema';

const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
const STATUSES = ['not_started', 'attempted', 'solved', 'mastered'] as const;

const STATUS_LABELS: Record<Status, string> = {
  not_started: 'Not started',
  attempted: 'Attempted',
  solved: 'Solved',
  mastered: 'Mastered',
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function asDifficulty(value?: string): Difficulty | undefined {
  return DIFFICULTIES.find((d) => d === value);
}

function asStatus(value?: string): Status | undefined {
  return STATUSES.find((s) => s === value);
}

const selectClass =
  'w-full min-w-0 rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent';
const wideColumn = 'hidden @min-[52rem]:table-cell';

export async function ProblemCatalog({
  searchParams,
  track,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  track: 'dsa' | 'design';
}) {
  const sp = await searchParams;
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);

  const list = track === 'design' ? 'all' : resolveProblemList(sp.list, (await cookies()).get(LIST_COOKIE)?.value, true);
  const basePath = track === 'design' ? '/system-design' : '/problems';
  const rawDue = first(sp.due);
  const filters: ProblemFilters = {
    track,
    list,
    topic: first(sp.topic) || undefined,
    difficulty: asDifficulty(first(sp.difficulty)),
    status: asStatus(first(sp.status)),
    due: rawDue === 'today' || rawDue === 'overdue' ? rawDue : undefined,
    q: first(sp.q) || undefined,
  };

  const [rows, topicSummaries, listOptions, globalSummary] = await Promise.all([
    getProblemsWithProgress(today, filters),
    getTopicSummaries(today, list, track),
    track === 'dsa' ? getProblemListSummaries() : Promise.resolve([]),
    getTopicSummaries(today, 'all', track),
  ]);

  const secondaryFilters = [filters.topic, filters.difficulty, filters.status, filters.due];
  const activeFilterCount = secondaryFilters.filter(Boolean).length;
  const hasFilters = activeFilterCount > 0 || Boolean(filters.q);

  return (
    <div className="space-y-6">
      <PracticeNav active={track === 'design' ? 'design' : 'coding'} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">{track === 'design' ? 'System Design' : 'Coding practice'}</h1>
          <p className="text-sm text-muted">
            {rows.length} of {topicSummaries.reduce((acc, t) => acc + t.total, 0)} {track === 'design' ? 'design prompts' : 'coding problems'}
            {hasFilters ? ' (filtered)' : ''}
          </p>
        </div>
      </div>

      <Card className="@container">
        <form
          key={JSON.stringify([list, filters.q, ...secondaryFilters])}
          action={basePath}
          method="get"
          aria-label="Find problems"
          className="max-w-5xl space-y-3"
        >
          {track === 'dsa' && <input type="hidden" name="list" value={list} />}
          <div className={track === 'dsa' ? 'grid items-start gap-3 @min-[38rem]:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]' : ''}>
            {track === 'dsa' && <ProblemListSelector value={list} options={[...listOptions, {
              slug: 'all', name: 'All coding problems',
              total: globalSummary.reduce((n, topic) => n + topic.total, 0),
              solved: globalSummary.reduce((n, topic) => n + topic.solved, 0),
            }]} />}
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-0 basis-36 grow flex-col gap-1.5 text-xs text-muted">
                Search
                <input type="search" name="q" defaultValue={filters.q ?? ''} placeholder="Title or pattern tag…" className={selectClass} />
              </label>
              <Button type="submit" variant="secondary">Search</Button>
            </div>
          </div>

          <details className="group">
            <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-lg border border-panel-border px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500 [&::-webkit-details-marker]:hidden">
              <span>{activeFilterCount ? `Filters (${activeFilterCount})` : 'Filters'}</span>
              <svg aria-hidden="true" className="group-open:rotate-180" width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <div className="mt-3 grid gap-3 @min-[26rem]:grid-cols-2 @min-[52rem]:grid-cols-4">
              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Topic
                <select name="topic" defaultValue={filters.topic ?? ''} className={selectClass}>
                  <option value="">All topics</option>
                  {topicSummaries.filter((t) => t.total > 0).map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name} ({t.solved}/{t.total})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Difficulty
                <select name="difficulty" defaultValue={filters.difficulty ?? ''} className={selectClass}>
                  <option value="">Any</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d[0].toUpperCase() + d.slice(1)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Status
                <select name="status" defaultValue={filters.status ?? ''} className={selectClass}>
                  <option value="">Any</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                Due
                <select name="due" defaultValue={filters.due ?? ''} className={selectClass}>
                  <option value="">Any</option>
                  <option value="today">Due today</option>
                  <option value="overdue">Overdue</option>
                </select>
              </label>
            </div>
            <Button type="submit" variant="secondary" className="mt-3">Apply filters</Button>
          </details>
          {hasFilters && (
            <Link
              href={track === 'design' ? basePath : `${basePath}?list=${list}`}
              className="inline-block text-xs text-muted hover:text-slate-200"
            >
              Clear search and filters
            </Link>
          )}
        </form>
      </Card>

      <div className="@container rounded-xl border border-panel-border">
        <table aria-label={track === 'design' ? 'Design prompts' : 'Coding problems'} className="w-full table-fixed text-left text-sm @min-[52rem]:table-auto">
          <thead className="hidden bg-[#0e1117] text-xs tracking-wide text-muted uppercase @min-[52rem]:table-header-group">
            <tr>
              <th className="px-4 py-3 font-medium">#</th>
              <th className="px-4 py-3 font-medium">Title</th>
              <th className="px-4 py-3 font-medium">Topic</th>
              <th className="px-4 py-3 font-medium">Difficulty</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Streak</th>
              <th className="px-4 py-3 font-medium">Next review</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-panel-border">
            {rows.map((row) => (
              <tr key={row.id} className="transition-colors hover:bg-white/[0.03]">
                <td className={`${wideColumn} px-4 py-2.5 font-mono text-xs text-muted`}>
                  {String(row.id).padStart(3, '0')}
                </td>
                <td className="px-4 py-3 wrap-anywhere @min-[52rem]:py-2.5">
                  <Link
                    href={`/problems/${row.slug}${track === 'design' ? '/design' : ''}`}
                    className="font-medium text-slate-100 hover:text-accent"
                  >
                    {row.title}
                  </Link>
                  {row.isPremium && (
                    <span className="ml-2 align-middle">
                      <PremiumBadge />
                    </span>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 @min-[52rem]:hidden">
                    <DifficultyBadge difficulty={row.difficulty} />
                    <StatusBadge status={row.status} />
                    {row.nextReviewDate && (
                      <span className="text-xs text-muted">Next review · {relativeDayLabel(row.nextReviewDate, today)}</span>
                    )}
                  </div>
                </td>
                <td className={`${wideColumn} px-4 py-2.5 wrap-anywhere text-muted`}>{row.topicName}</td>
                <td className={`${wideColumn} px-4 py-2.5`}>
                  <DifficultyBadge difficulty={row.difficulty} />
                </td>
                <td className={`${wideColumn} px-4 py-2.5`}>
                  <StatusBadge status={row.status} />
                </td>
                <td className={`${wideColumn} px-4 py-2.5 text-muted tabular-nums`}>
                  {row.successStreak > 0 ? `${row.successStreak}×` : '—'}
                </td>
                <td className={`${wideColumn} px-4 py-2.5 whitespace-nowrap text-muted`}>
                  {relativeDayLabel(row.nextReviewDate, today)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <EmptyState>No problems match these filters.</EmptyState>}
      </div>
    </div>
  );
}
