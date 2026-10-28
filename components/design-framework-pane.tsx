'use client';

import { cn } from '@/lib/cn';
import {
  DESIGN_PHASES,
  formatClock,
  type DesignPhase,
} from '@/lib/design';

export interface DesignFrameworkState {
  activeIndex: number;
  phaseSeconds: number[];
  running: boolean;
  completed: ReadonlySet<number>;
  deliverables: ReadonlySet<string>;
}

export function DesignFrameworkPane({
  textScale = 1,
  state,
  onSelect,
  onToggleDeliverable,
  onStart,
  onPause,
  onNext,
}: {
  textScale?: number;
  state: DesignFrameworkState;
  onSelect: (index: number) => void;
  onToggleDeliverable: (phase: DesignPhase, deliverable: string) => void;
  onStart: () => void;
  onPause: () => void;
  onNext: () => void;
}) {
  const totalSeconds = DESIGN_PHASES.reduce(
    (total, _phase, index) => total + (state.phaseSeconds[index] ?? 0),
    0,
  );
  const targetSeconds = DESIGN_PHASES.reduce((total, phase) => total + phase.minutes * 60, 0);
  const progress = Math.min(1, totalSeconds / targetSeconds);
  const activePhase = DESIGN_PHASES[state.activeIndex];
  const activeSeconds = state.phaseSeconds[state.activeIndex] ?? 0;
  const activeTarget = activePhase.minutes * 60;
  const overTarget = activeSeconds > activeTarget;
  const isLast = state.activeIndex === DESIGN_PHASES.length - 1;

  return (
    <div style={{ zoom: textScale }} className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-panel-border px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">
              Delivery framework
            </p>
            <p className="mt-1 text-sm text-slate-300">
              {state.completed.size}/{DESIGN_PHASES.length} phases · 40 min target
            </p>
          </div>
          <span className="shrink-0 font-mono text-sm text-slate-200 tabular-nums">
            {formatClock(totalSeconds)}
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-teal-300 transition-[width] duration-500"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <ol className="space-y-1.5">
          {DESIGN_PHASES.map((phase, index) => {
            const isActive = index === state.activeIndex;
            const isDone = state.completed.has(index);
            const seconds = state.phaseSeconds[index] ?? 0;
            const target = phase.minutes * 60;
            const phaseOver = isActive && seconds > target;
            return (
              <li
                key={phase.key}
                className={cn(
                  'overflow-hidden rounded-xl border transition-colors',
                  isActive
                    ? 'border-accent/50 bg-accent/[0.07]'
                    : isDone
                      ? 'border-emerald-500/25 bg-emerald-500/[0.03]'
                      : 'border-panel-border bg-white/[0.015]',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(index)}
                  aria-expanded={isActive}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left"
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold tabular-nums',
                      isActive
                        ? 'border-accent/60 bg-accent/20 text-accent'
                        : isDone
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-panel-border text-muted',
                    )}
                  >
                    {isDone ? '✓' : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'flex items-center gap-2 text-sm font-medium',
                        isActive ? 'text-white' : 'text-slate-300',
                      )}
                    >
                      {phase.label}
                      {phase.optional && (
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-medium tracking-wide text-muted uppercase">
                          optional
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[11px] tabular-nums',
                      phaseOver ? 'text-amber-300' : 'text-muted',
                    )}
                  >
                    {isActive || seconds > 0 ? formatClock(seconds) : `${phase.minutes}:00`}
                  </span>
                </button>

                {isActive && (
                  <div className="border-t border-white/[0.05] px-3 pt-3 pb-3">
                    <p className="text-xs leading-relaxed text-slate-300">{phase.prompt}</p>

                    <p className="mt-3 text-[10px] font-semibold tracking-wide text-muted uppercase">
                      Leave with
                    </p>
                    <div className="mt-1.5 space-y-1">
                      {phase.deliverables.map((deliverable) => {
                        const key = `${phase.key}:${deliverable}`;
                        const checked = state.deliverables.has(key);
                        return (
                          <label
                            key={key}
                            className={cn(
                              'flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors',
                              checked
                                ? 'bg-emerald-500/[0.07] text-slate-200'
                                : 'text-slate-400 hover:bg-white/[0.03]',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleDeliverable(phase, deliverable)}
                              className="mt-0.5 accent-emerald-500"
                            />
                            <span>{deliverable}</span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.05] pt-3">
                      <span
                        className={cn(
                          'font-mono text-[11px] tabular-nums',
                          overTarget ? 'text-amber-300' : 'text-muted',
                        )}
                      >
                        {formatClock(activeSeconds)} / {phase.minutes}:00
                        {overTarget && ' · over target'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {state.running ? (
                          <button
                            type="button"
                            onClick={onPause}
                            className="cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-slate-500"
                          >
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onStart}
                            className="cursor-pointer rounded-lg border border-accent/50 bg-accent/15 px-2.5 py-1 text-[11px] font-medium text-accent transition-colors hover:bg-accent/25"
                          >
                            {activeSeconds > 0 ? 'Resume' : 'Start phase'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onNext}
                          className="cursor-pointer rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#7a6bf0]"
                        >
                          {isLast ? 'Finish' : 'Next →'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
