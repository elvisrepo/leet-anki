'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DifficultyBadge, OutcomeBadge } from '@/components/badges';
import { OUTCOME_META } from '@/components/review-session';
import { Button, Card } from '@/components/ui';
import { logAttempt } from '@/app/actions';
import { cn } from '@/lib/cn';
import type { InterviewProblem } from '@/lib/queries';
import type { Outcome } from '@/lib/db/schema';

const TARGET_SECONDS = 35 * 60;
const WARN_SECONDS = 45 * 60;

function formatClock(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

interface Debrief {
  outcome: Outcome;
  nextReviewDate: string;
  intervalDays: number;
  elapsed: number;
}

export function InterviewSession({ problem }: { problem: InterviewProblem }) {
  const router = useRouter();
  const [phase, setPhase] = useState<'solving' | 'rate' | 'done'>('solving');
  const [elapsed, setElapsed] = useState(0);
  const [frozenElapsed, setFrozenElapsed] = useState(0);
  const [note, setNote] = useState('');
  const [debrief, setDebrief] = useState<Debrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (phase !== 'solving') return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const finish = () => {
    setFrozenElapsed(elapsed);
    setPhase('rate');
  };

  const resume = () => {
    setError(null);
    setPhase('solving');
  };

  const rate = (outcome: Outcome) => {
    setError(null);
    startTransition(async () => {
      const clock = formatClock(frozenElapsed);
      const composed = note.trim() ? `${note.trim()} · mock ${clock}` : `mock interview ${clock}`;
      const res = await logAttempt({ problemId: problem.problemId, outcome, note: composed });
      if (res.ok) {
        setDebrief({
          outcome,
          nextReviewDate: res.nextReviewDate,
          intervalDays: res.intervalDays,
          elapsed: frozenElapsed,
        });
        setPhase('done');
      } else {
        setError(res.error);
      }
    });
  };

  const clockClass =
    elapsed >= WARN_SECONDS
      ? 'text-rose-400'
      : elapsed >= TARGET_SECONDS
        ? 'text-amber-300'
        : 'text-slate-100';

  if (phase === 'done' && debrief) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-xl font-semibold text-white">Debrief</h1>
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <OutcomeBadge outcome={debrief.outcome} />
            <DifficultyBadge difficulty={problem.difficulty} />
            <span className="text-muted">· {problem.topicName}</span>
          </div>
          <h2 className="text-lg font-semibold text-white">{problem.title}</h2>
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">Time</dt>
              <dd className="font-mono text-slate-100">{formatClock(debrief.elapsed)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Rating</dt>
              <dd className="text-slate-100">
                {OUTCOME_META.find((m) => m.outcome === debrief.outcome)?.label}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Next review</dt>
              <dd className="text-slate-100">
                in {debrief.intervalDays}d ({debrief.nextReviewDate})
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <a
              href={problem.leetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              LeetCode ↗
            </a>
            {problem.neetcodeUrl && (
              <a
                href={problem.neetcodeUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
              >
                NeetCode solution ↗
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-3 border-t border-panel-border pt-4">
            <Button
              onClick={() => router.push(`/interview?x=${problem.slug}`)}
              disabled={pending}
            >
              New problem
            </Button>
            <Link
              href="/"
              className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200 hover:border-slate-500"
            >
              Back to dashboard
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-white">Mock interview</h1>
        <div className="text-right">
          <div className={cn('font-mono text-lg tabular-nums', clockClass)}>
            {formatClock(phase === 'rate' ? frozenElapsed : elapsed)}
          </div>
          <div className="text-[10px] text-muted">target {formatClock(TARGET_SECONDS)}</div>
        </div>
      </div>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <DifficultyBadge difficulty={problem.difficulty} />
          {problem.isPremium && <span className="text-xs text-amber-300">Premium</span>}
          <span className="text-muted">· {problem.patternTags[0] ?? problem.topicName}</span>
        </div>
        <h2 className="text-xl font-semibold text-white">{problem.title}</h2>
        <p className="text-sm text-muted">
          Solve it on LeetCode in a new tab — timed, no hints, no approach video. Open the links
          only after you finish.
        </p>

        {phase === 'solving' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-panel-border pt-4">
            <Button onClick={finish}>Finish attempt</Button>
            <span className="text-xs text-muted">
              Solve first, then come back to rate yourself.
            </span>
          </div>
        ) : (
          <div className="space-y-4 border-t border-panel-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-100">
                  Stopped at {formatClock(frozenElapsed)}. How did it go?
                </div>
                <div className="text-xs text-muted">
                  Links revealed — check the approach only after rating honestly.
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={problem.leetcodeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                >
                  LeetCode ↗
                </a>
                {problem.neetcodeUrl && (
                  <a
                    href={problem.neetcodeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                  >
                    NeetCode solution ↗
                  </a>
                )}
              </div>
            </div>

            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (what tripped you up?)"
              className="w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {OUTCOME_META.map((meta) => (
                <button
                  key={meta.outcome}
                  type="button"
                  disabled={pending}
                  onClick={() => rate(meta.outcome)}
                  className={cn(
                    'cursor-pointer rounded-lg px-3 py-2.5 text-left text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    meta.className,
                  )}
                >
                  <span className="block text-sm font-semibold">{meta.label}</span>
                  <span className="block text-[11px] opacity-80">{meta.hint}</span>
                </button>
              ))}
            </div>

            {error && <p className="text-sm text-rose-400">{error}</p>}

            <Button type="button" variant="ghost" size="sm" onClick={resume} disabled={pending}>
              Keep solving
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
