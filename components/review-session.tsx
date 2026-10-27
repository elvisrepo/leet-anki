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
    if (!current) return;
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
    setNote('');
    setError(null);
    setIndex((i) => i + 1);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }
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
        <h1 className="text-xl font-semibold text-white">Session complete</h1>
        <p className="mt-1 text-sm text-muted">
          {results.length} logged · {queue.length - results.length} skipped
        </p>
        {results.length > 0 && (
          <ul className="mt-4 divide-y divide-panel-border">
            {results.map((r) => (
              <li key={r.slug} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-200">{r.title}</span>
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
        <h1 className="font-semibold text-white">
          {mode === 'random' ? 'Random review' : 'Review session'}
        </h1>
        <span className="text-muted">
          {index + 1} / {queue.length}
        </span>
      </div>
      {mode === 'random' && (
        <p className="text-xs text-muted">
          Due dates ignored — your ratings still reschedule these normally.
        </p>
      )}
      <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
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

        <h2 className="text-xl font-semibold text-white">{current.title}</h2>
        <MistakePanel key={current.problemId} problemId={current.problemId} review />

        <div className="flex flex-wrap gap-2">
          <a
            href={current.leetcodeUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
          >
            Open on LeetCode ↗
          </a>
          {current.neetcodeUrl && (
            <a
              href={current.neetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              NeetCode ↗
            </a>
          )}
        </div>

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional note (what tripped you up?)"
          className="w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {OUTCOME_META.map((meta, i) => (
            <button
              key={meta.outcome}
              type="button"
              disabled={pending}
              onClick={() => log(meta.outcome)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-2.5 text-left text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                meta.className,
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

        {error && <p className="text-sm text-rose-400">{error}</p>}

        <div className="flex items-center justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={skip} disabled={pending}>
            Skip<span className="hidden sm:inline"> (s)</span> — not scheduled
          </Button>
          <span className="hidden text-xs text-muted sm:inline">keys 1–4 to rate</span>
        </div>
      </Card>
    </div>
  );
}
