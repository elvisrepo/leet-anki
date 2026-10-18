'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { logAttempt, type LogAttemptResult } from '@/app/actions';
import { OUTCOME_META } from '@/components/review-session';
import { cn } from '@/lib/cn';
import { composeDesignNote, DESIGN_PHASES, DESIGN_RUBRIC, formatClock } from '@/lib/design';
import type { Outcome } from '@/lib/db/schema';

const textareaClass =
  'w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent';

export function DesignSession({
  problemId,
  followUps,
}: {
  problemId: number;
  followUps: string[];
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [phaseTimes, setPhaseTimes] = useState<number[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [phaseElapsed, setPhaseElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [covered, setCovered] = useState<Set<string>>(new Set());
  const [revealed, setRevealed] = useState(0);
  const [note, setNote] = useState('');
  const [noteTouched, setNoteTouched] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<LogAttemptResult | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setElapsed((e) => e + 1);
      setPhaseElapsed((p) => p + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const composed = composeDesignNote({
    elapsedSeconds: elapsed,
    phasesCompleted: finished ? DESIGN_PHASES.length : phaseIndex,
    totalPhases: DESIGN_PHASES.length,
    covered: [...covered],
  });
  const shownNote = noteTouched ? note : composed;

  const start = () => {
    setStarted(true);
    setRunning(true);
  };

  const nextPhase = () => {
    setPhaseTimes((times) => [...times, phaseElapsed]);
    if (phaseIndex + 1 >= DESIGN_PHASES.length) {
      setRunning(false);
      setFinished(true);
      setPhaseIndex(DESIGN_PHASES.length);
    } else {
      setPhaseIndex((i) => i + 1);
      setPhaseElapsed(0);
    }
  };

  const toggleCovered = (item: string) => {
    setCovered((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });
  };

  const log = (outcome: Outcome) => {
    startTransition(async () => {
      const res = await logAttempt({ problemId, outcome, note: shownNote.trim() || undefined });
      setResult(res);
      if (res.ok) router.refresh();
    });
  };

  const activePhase = DESIGN_PHASES[Math.min(phaseIndex, DESIGN_PHASES.length - 1)];
  const targetSeconds = activePhase.minutes * 60;
  const overTarget = phaseElapsed > targetSeconds;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'font-mono text-2xl tabular-nums',
              running ? 'text-white' : 'text-slate-400',
            )}
          >
            {formatClock(elapsed)}
          </span>
          <span className="text-xs text-muted">total · target 40:00</span>
        </div>
        <div className="flex items-center gap-2">
          {finished ? (
            <span className="rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
              Session complete — self-review below
            </span>
          ) : !started ? (
            <button
              type="button"
              onClick={start}
              className="cursor-pointer rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-[#0b0d12] transition-colors hover:brightness-110"
            >
              Start session
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
              >
                {running ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={nextPhase}
                className="cursor-pointer rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-[#0b0d12] transition-colors hover:brightness-110"
              >
                {phaseIndex + 1 >= DESIGN_PHASES.length ? 'Finish session' : 'Next phase →'}
              </button>
            </>
          )}
        </div>
      </div>

      <ol className="space-y-1.5">
        {DESIGN_PHASES.map((phase, index) => {
          const isDone = index < phaseIndex || finished;
          const isActive = index === phaseIndex && !finished;
          const time = phaseTimes[index];
          return (
            <li
              key={phase.key}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm',
                isActive
                  ? 'border-accent/60 bg-accent/5'
                  : isDone
                    ? 'border-panel-border bg-white/[0.02]'
                    : 'border-panel-border opacity-60',
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <span
                  className={cn(
                    'font-medium',
                    isActive ? 'text-white' : isDone ? 'text-slate-300' : 'text-slate-400',
                  )}
                >
                  {isDone ? '✓ ' : ''}
                  {phase.label}
                </span>
                <span
                  className={cn(
                    'shrink-0 font-mono text-xs tabular-nums',
                    isActive && overTarget ? 'text-amber-400' : 'text-muted',
                  )}
                >
                  {isActive
                    ? `${formatClock(phaseElapsed)} / ${phase.minutes}:00`
                    : isDone
                      ? formatClock(time ?? phase.minutes * 60)
                      : `${phase.minutes}:00`}
                </span>
              </div>
              {isActive && <p className="mt-1 text-xs text-muted">{phase.prompt}</p>}
            </li>
          );
        })}
      </ol>

      {followUps.length > 0 && (
        <div className="border-t border-panel-border pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-muted uppercase">
              Interviewer follow-ups
            </span>
            {revealed < followUps.length && (
              <button
                type="button"
                onClick={() => setRevealed((r) => r + 1)}
                className="cursor-pointer text-xs text-accent hover:underline"
              >
                Reveal next question ({revealed}/{followUps.length})
              </button>
            )}
          </div>
          {revealed === 0 ? (
            <p className="text-xs text-muted">
              Answer from memory first — reveal follow-ups one at a time to pressure-test the design.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {followUps.slice(0, revealed).map((q, i) => (
                <li key={i} className="rounded-lg bg-white/[0.04] px-3 py-2 text-sm text-slate-200">
                  <span className="mr-1.5 text-xs text-accent">{i + 1}.</span>
                  {q}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="border-t border-panel-border pt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-muted uppercase">
            Self-review
          </span>
          <span className="text-xs text-muted tabular-nums">
            {covered.size}/{DESIGN_RUBRIC.length} covered
          </span>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {DESIGN_RUBRIC.map((item) => (
            <label
              key={item}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                covered.has(item)
                  ? 'border-emerald-500/50 bg-emerald-500/5 text-slate-200'
                  : 'border-panel-border text-slate-400 hover:border-slate-500',
              )}
            >
              <input
                type="checkbox"
                checked={covered.has(item)}
                onChange={() => toggleCovered(item)}
                className="accent-emerald-500"
              />
              {item}
            </label>
          ))}
        </div>
      </div>

      <div className="border-t border-panel-border pt-4">
        <span className="mb-2 block text-xs font-semibold tracking-wide text-muted uppercase">
          Log attempt
        </span>
        <textarea
          rows={2}
          value={shownNote}
          onChange={(e) => {
            setNoteTouched(true);
            setNote(e.target.value);
          }}
          placeholder="Session summary (auto-filled from the timer and rubric — edit freely)"
          className={textareaClass}
        />
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {OUTCOME_META.map((meta, index) => (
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
                <span className="ml-1.5 rounded bg-black/20 px-1 text-[10px] font-normal">
                  {index + 1}
                </span>
              </span>
              <span className="block text-[11px] opacity-80">{meta.hint}</span>
            </button>
          ))}
        </div>
        {result &&
          (result.ok ? (
            <p className="mt-3 text-sm text-emerald-400">
              Logged{result.mastered ? ' — mastered!' : ''}. Next review in {result.intervalDays}{' '}
              day{result.intervalDays === 1 ? '' : 's'} ({result.nextReviewDate}).
            </p>
          ) : (
            <p className="mt-3 text-sm text-rose-400">{result.error}</p>
          ))}
      </div>
    </div>
  );
}
