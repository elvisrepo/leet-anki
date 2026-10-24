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
  'rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent';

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

  const hasFilters = Boolean(
    filters.topic || filters.difficulty || filters.status || filters.due || filters.q,
  );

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

      <Card>
        {track === 'dsa' && <div className="mb-4 max-w-sm">
          <ProblemListSelector value={list} options={[...listOptions, {
            slug: 'all', name: 'All coding problems',
            total: globalSummary.reduce((n, topic) => n + topic.total, 0),
            solved: globalSummary.reduce((n, topic) => n + topic.solved, 0),
          }]} />
        </div>}
        <form action={basePath} method="get" className="flex flex-wrap items-end gap-3">
          {track === 'dsa' && <input type="hidden" name="list" value={list} />}
          <label className="flex flex-col gap-1 text-xs text-muted">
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

          <label className="flex flex-col gap-1 text-xs text-muted">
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

          <label className="flex flex-col gap-1 text-xs text-muted">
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

          <label className="flex flex-col gap-1 text-xs text-muted">
            Due
            <select name="due" defaultValue={filters.due ?? ''} className={selectClass}>
              <option value="">Any</option>
              <option value="today">Due today</option>
              <option value="overdue">Overdue</option>
            </select>
          </label>

          <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted">
            Search
            <input
              name="q"
              defaultValue={filters.q ?? ''}
              placeholder="Title or pattern tag…"
              className={selectClass}
            />
          </label>

          <div className="flex items-center gap-2 pb-0.5">
            <Button type="submit" variant="secondary" size="sm">
              Apply
            </Button>
            {hasFilters && (
              <Link href={track === 'design' ? basePath : `${basePath}?list=${list}`} className="text-xs text-muted hover:text-slate-200">
                Clear
              </Link>
            )}
          </div>
        </form>
      </Card>

      <div className="overflow-x-auto rounded-xl border border-panel-border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-[#0e1117] text-xs tracking-wide text-muted uppercase">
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
                <td className="px-4 py-2.5 font-mono text-xs text-muted">
                  {String(row.id).padStart(3, '0')}
                </td>
                <td className="px-4 py-2.5">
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
                </td>
                <td className="px-4 py-2.5 text-muted">{row.topicName}</td>
                <td className="px-4 py-2.5">
                  <DifficultyBadge difficulty={row.difficulty} />
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge status={row.status} />
                </td>
                <td className="px-4 py-2.5 text-muted tabular-nums">
                  {row.successStreak > 0 ? `${row.successStreak}×` : '—'}
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">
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
