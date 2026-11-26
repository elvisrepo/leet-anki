'use client';

import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { MistakePanel, MistakeCapture } from './mistakes';
import Link from 'next/link';
import { DifficultyBadge, OutcomeBadge } from '@/components/badges';
import { Button, Card } from '@/components/ui';
import { logAttempt } from '@/app/actions';
import { OutcomeButtons, OUTCOME_META } from './outcome-buttons';
import type { Difficulty, Outcome } from '@/lib/db/schema';

export interface ReviewItem {
  problemId: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  topicName: string;
  leetcodeUrl: string;
  neetcodeUrl: string | null;
  isPremium: boolean;
  patternTags: string[];
  dueLabel: string;
  successStreak: number;
}
interface LoggedResult {
  attemptId: number; problemId: number;
  title: string;
  slug: string;
  outcome: Outcome;
  nextReviewDate: string;
  intervalDays: number;
}

export function ReviewSession({
  items,
  mode = 'due',
  emptyState,
}: {
  items: ReviewItem[];
  mode?: 'due' | 'random';
  emptyState?: ReactNode;
}) {
  // Snapshot the queue: server revalidations (which drop logged problems from
  // the due list) must not shift the session under the user's feet.
  const [queue, setQueue] = useState(items);
  const [selectedId, setSelectedId] = useState(items[0]?.problemId);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [results, setResults] = useState<LoggedResult[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (queue.length === 0 && items.length > 0) setQueue(items);

  const handled = new Set([...results.map(result => result.problemId), ...skipped]);
  const remaining = queue.filter(item => !handled.has(item.problemId));
  const index = Math.max(0, remaining.findIndex(item => item.problemId === selectedId));
  const current = remaining[index];
  const note = current ? notes[current.problemId] ?? '' : '';
  const nextAfterFinishing = (remaining[index + 1] ?? remaining[0])?.problemId;

  const select = (id: number | undefined) => {
    if (pending || id === undefined) return;
    setError(null);
    setSelectedId(id);
  };

  const log = (outcome: Outcome) => {
    if (!current || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await logAttempt({ problemId: current.problemId, outcome, note });
      if (res.ok) {
        setResults((prev) => [
          ...prev,
          {
            attemptId: res.attemptId, problemId: current.problemId,
            title: current.title,
            slug: current.slug,
            outcome,
            nextReviewDate: res.nextReviewDate,
            intervalDays: res.intervalDays,
          },
        ]);
        setSelectedId(nextAfterFinishing);
      } else {
        setError(res.error);
      }
    });
  };

  const skip = () => {
    if (!current || pending) return;
    setError(null);
    setSkipped(previous => [...previous, current.problemId]);
    setSelectedId(nextAfterFinishing);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || pending || !current) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,button,a,[contenteditable],dialog')) return;
      if (event.key === 's') {
        event.preventDefault();
        skip();
        return;
      }
      const i = ['1', '2', '3', '4'].indexOf(event.key);
      if (i >= 0 && !pending && current) {
        event.preventDefault();
        log(OUTCOME_META[i].outcome);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, current, note, nextAfterFinishing]);

  if (queue.length === 0) return emptyState;

  if (!current) {
    return (
      <Card>
        <h2 className="text-xl font-semibold text-white">Session complete</h2>
        <p className="mt-1 text-sm text-muted">
          {results.length} logged · {skipped.length} skipped
        </p>
        {results.length > 0 && (
          <ul className="mt-4 divide-y divide-panel-border">
            {results.map((r) => (
              <li key={r.slug} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <Link href={`/problems/${r.slug}/solve`} className="min-w-0 flex-1 truncate text-slate-200 hover:text-accent hover:underline">{r.title}</Link>
                <OutcomeBadge outcome={r.outcome} />
                <MistakeCapture problemId={r.problemId} attemptId={r.attemptId} label="Capture mistake" />
                <span className="text-xs whitespace-nowrap text-muted">
                  next in {r.intervalDays}d
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex gap-3">
          <Link
            href="/"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-[#7a6bf0]"
          >
            Back to dashboard
          </Link>
          <Link
            href="/problems"
            className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200 hover:border-slate-500"
          >
            Browse problems
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm">
        <h2 className="font-semibold text-white">
          {mode === 'random' ? 'Random practice' : 'Due for review'}
        </h2>
        <span className="text-muted">
          {remaining.length} left
        </span>
      </div>
      {mode === 'random' && (
        <p className="text-xs text-muted">
          Due dates ignored — your ratings still reschedule these normally.
        </p>
      )}
      <div role="progressbar" aria-label="Review session progress" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={handled.size} className="h-1.5 overflow-hidden rounded-full bg-white/5">
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${(handled.size / queue.length) * 100}%` }}
        />
      </div>

      {remaining.length > 1 && (
        <nav aria-label="Review queue" className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted">
            Review problem
            <select
              value={current.problemId}
              onChange={event => select(Number(event.target.value))}
              disabled={pending}
              className="max-w-full rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200"
            >
              {remaining.map(item => <option key={item.problemId} value={item.problemId}>{item.title}</option>)}
            </select>
          </label>
          <Button type="button" size="sm" variant="secondary" disabled={pending || index === 0} onClick={() => select(remaining[index - 1]?.problemId)}>← Previous</Button>
          <Button type="button" size="sm" variant="secondary" disabled={pending || index === remaining.length - 1} onClick={() => select(remaining[index + 1]?.problemId)}>Next →</Button>
        </nav>
      )}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{current.topicName}</span>
          <DifficultyBadge difficulty={current.difficulty} />
          {mode === 'random' ? (
            <span className="text-muted">· random practice</span>
          ) : (
            <span className="text-muted">· due {current.dueLabel}</span>
          )}
          {current.successStreak > 0 && (
            <span className="text-muted">· streak {current.successStreak}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-2xl font-semibold text-white">
            <Link href={`/problems/${current.slug}/solve`} className="rounded hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">{current.title}</Link>
          </h3>
          <Link href={`/problems/${current.slug}/solve`} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#7a6bf0]">Solve problem →</Link>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Link href={`/problems/${current.slug}`} className="text-muted hover:text-accent hover:underline">Attempt history</Link>
          <a
            href={current.leetcodeUrl}
            target="_blank"
            rel="noreferrer"
            className="text-muted hover:text-accent hover:underline"
          >
            Open on LeetCode ↗
          </a>
          {current.neetcodeUrl && (
            <a
              href={current.neetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="text-muted hover:text-accent hover:underline"
            >
              NeetCode ↗
            </a>
          )}
        </div>

        <details key={current.problemId} className="rounded-lg border border-panel-border p-3">
          <summary className="cursor-pointer text-sm text-accent">Mistakes to revisit for this problem</summary>
          <div className="mt-4"><MistakePanel problemId={current.problemId} review /></div>
        </details>

        <div className="space-y-3 border-t border-panel-border pt-4">
          <div>
            <h4 className="text-sm font-semibold text-white">How did it go?</h4>
            <p className="mt-1 text-xs text-muted">Rate after practicing. Each rating saves an attempt and updates the review date.</p>
          </div>
          <label className="block space-y-2 text-xs text-muted">
            <span>Reflection (optional)</span>
          <input
            aria-label="Review reflection"
            disabled={pending}
            value={note}
            onChange={(e) => {
              const value = e.target.value;
              setNotes(previous => ({ ...previous, [current.problemId]: value }));
            }}
            placeholder="Optional note (what tripped you up?)"
            className="w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
          />
          </label>

          <OutcomeButtons pending={pending} onRate={log} />

          {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
          {pending && <p role="status" className="text-xs text-muted">Saving rating…</p>}

          <div className="flex items-center justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={skip} disabled={pending}>
              Skip<span className="hidden sm:inline"> (s)</span> — keep due date
            </Button>
            <span className="hidden text-xs text-muted sm:inline">1–4 to rate · S to skip</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
