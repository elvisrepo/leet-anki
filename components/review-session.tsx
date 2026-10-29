'use client';

import { useEffect, useState, useTransition } from 'react';
import { MistakePanel, MistakeCapture } from './mistakes';
import Link from 'next/link';
import { DifficultyBadge, OutcomeBadge } from '@/components/badges';
import { Button, Card } from '@/components/ui';
import { logAttempt } from '@/app/actions';
import { cn } from '@/lib/cn';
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

export const OUTCOME_META: { outcome: Outcome; label: string; hint: string; className: string }[] = [
  {
    outcome: 'independent',
    label: 'Solved it',
    hint: 'No hints, from scratch',
    className: 'bg-emerald-600/90 hover:bg-emerald-600',
  },
  {
    outcome: 'hints',
    label: 'With hints',
    hint: 'Needed a nudge',
    className: 'bg-amber-600/90 hover:bg-amber-600',
  },
  {
    outcome: 'solution',
    label: 'Saw solution',
    hint: 'Could not get there',
    className: 'bg-rose-600/80 hover:bg-rose-600',
  },
  {
    outcome: 'fail',
    label: 'Failed review',
    hint: 'Blanked on a repeat',
    className: 'bg-red-700/80 hover:bg-red-700',
  },
];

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
}: {
  items: ReviewItem[];
  mode?: 'due' | 'random';
}) {
  // Snapshot the queue: server revalidations (which drop logged problems from
  // the due list) must not shift the session under the user's feet.
  const [queue] = useState(items);
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [results, setResults] = useState<LoggedResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const current = queue[index];
  const done = index >= queue.length;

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
        setNote('');
        setIndex((i) => i + 1);
      } else {
        setError(res.error);
      }
    });
  };

  const skip = () => {
    if (!current || pending) return;
    setNote('');
    setError(null);
    setIndex((i) => i + 1);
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
  }, [pending, current, note]);

  if (done) {
    return (
      <Card>
        <h2 className="text-xl font-semibold text-white">Session complete</h2>
        <p className="mt-1 text-sm text-muted">
          {results.length} logged · {queue.length - results.length} skipped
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
          {index + 1} / {queue.length}
        </span>
      </div>
      {mode === 'random' && (
        <p className="text-xs text-muted">
          Due dates ignored — your ratings still reschedule these normally.
        </p>
      )}
      <div role="progressbar" aria-label="Review session progress" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={index} className="h-1.5 overflow-hidden rounded-full bg-white/5">
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>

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
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note (what tripped you up?)"
            className="w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
          />
          </label>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {OUTCOME_META.map((meta, i) => (
              <button
                key={meta.outcome}
                type="button"
                disabled={pending}
                onClick={() => log(meta.outcome)}
                className={cn(
                  'cursor-pointer rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
                  ['border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20',
                   'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
                   'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
                   'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'][i],
                )}
              >
                <span className="block text-sm font-semibold">
                  {meta.label}
                  <span className="ml-1.5 hidden rounded bg-black/20 px-1 text-[10px] font-normal sm:inline">
                    {i + 1}
                  </span>
                </span>
                <span className="block text-[11px] opacity-80">{meta.hint}</span>
              </button>
            ))}
          </div>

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
