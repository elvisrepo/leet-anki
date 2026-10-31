'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { OutcomeBadge } from '@/components/badges';
import type { DesignAttemptSummary } from '@/lib/attempts';
import { cn } from '@/lib/cn';
import { formatDisplay } from '@/lib/dates';
import {
  DESIGN_RUBRIC,
  DESIGN_RUBRIC_MAX,
  DESIGN_SCORE_LABELS,
  rubricTotal,
  summarizeDesignReviews,
  type DesignReview,
  type DesignRubricKey,
  type DesignRubricScores,
} from '@/lib/design';
import { formatDurationLabel } from '@/lib/solve-timer';

type ReviewTab = 'rubric' | 'probes' | 'attempts';

const TAB_LABEL: Record<ReviewTab, string> = {
  rubric: 'Rubric',
  probes: 'Probes',
  attempts: 'Attempts',
};

export function DesignReviewPane({
  textScale = 1,
  textSizeControls,
  rubric,
  rubricTouched,
  latestReview,
  onScore,
  onResetRubric,
  followUps,
  revealed,
  onRevealNext,
  attempts,
  loadingAttemptId,
  onLoadAttempt,
}: {
  textScale?: number;
  textSizeControls?: ReactNode;
  rubric: DesignRubricScores;
  rubricTouched: boolean;
  latestReview: DesignReview | null;
  onScore: (key: DesignRubricKey, value: number) => void;
  onResetRubric: () => void;
  followUps: string[];
  revealed: number;
  onRevealNext: () => void;
  attempts: DesignAttemptSummary[];
  loadingAttemptId: number | null;
  onLoadAttempt: (attempt: DesignAttemptSummary) => void;
}) {
  const [tab, setTab] = useState<ReviewTab>('rubric');
  const total = rubricTotal(rubric);
  const summary = useMemo(
    () => summarizeDesignReviews(attempts.map((attempt) => attempt.designReview)),
    [attempts],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border px-2 py-1.5">
        <div className="flex min-w-0 flex-1 basis-48 items-center gap-1">{(Object.keys(TAB_LABEL) as ReviewTab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors',
              tab === key
                ? 'bg-accent/15 text-accent'
                : 'text-muted hover:bg-white/[0.03] hover:text-slate-200',
            )}
          >
            {TAB_LABEL[key]}
            {key === 'probes' && followUps.length > 0 && (
              <span className="ml-1 text-[9px] text-muted">
                {revealed}/{followUps.length}
              </span>
            )}
            {key === 'attempts' && attempts.length > 0 && (
              <span className="ml-1 text-[9px] text-muted">{attempts.length}</span>
            )}
          </button>
        ))}</div>
        {textSizeControls}
      </div>

      {tab === 'rubric' && (
        <div style={{ zoom: textScale }} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <div className="rounded-xl border border-panel-border bg-white/[0.02] p-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                  Self-review
                </p>
                <p className="mt-1 text-2xl font-semibold text-white tabular-nums">
                  {total}
                  <span className="text-sm font-normal text-muted"> / {DESIGN_RUBRIC_MAX}</span>
                </p>
              </div>
              <span className="pb-1 text-[10px] text-muted">4 dimensions · 0–4 each</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent to-teal-300 transition-[width]"
                style={{ width: `${(total / DESIGN_RUBRIC_MAX) * 100}%` }}
              />
            </div>
            {latestReview ? (
              <div className="mt-3 flex items-start justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2">
                <p className="text-[11px] leading-relaxed text-muted">
                  {rubricTouched
                    ? 'Scoring this attempt. Reset to compare with last time.'
                    : 'Pre-filled from your last attempt — adjust what changed.'}
                </p>
                {rubricTouched && (
                  <button
                    type="button"
                    onClick={onResetRubric}
                    className="shrink-0 cursor-pointer text-[10px] text-accent hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Score yourself after the attempt. The note and structured review save together.
              </p>
            )}
          </div>

          {summary.count > 0 && (
            <div className="mt-3 rounded-xl border border-teal-500/20 bg-teal-500/[0.04] px-3 py-2.5">
              <p className="text-[10px] font-semibold tracking-wide text-teal-300 uppercase">
                Trend · {summary.count} review{summary.count === 1 ? '' : 's'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                Average {summary.averageTotal.toFixed(1)}/{DESIGN_RUBRIC_MAX}
                {summary.weakest && (
                  <>
                    {' '}
                    · weakest <span className="text-slate-100">{summary.weakest.short}</span>
                  </>
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DESIGN_RUBRIC.map((category) => (
                  <span
                    key={category.key}
                    className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-muted"
                  >
                    {category.short} {summary.averages[category.key].toFixed(1)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 space-y-2.5">
            {DESIGN_RUBRIC.map((category) => (
              <div
                key={category.key}
                className="rounded-xl border border-panel-border bg-white/[0.015] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">{category.label}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                      {category.description}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 text-[9px] text-muted">
                    {DESIGN_SCORE_LABELS[rubric[category.key]]}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {category.signals.map((signal) => (
                    <span
                      key={signal}
                      className="rounded bg-white/[0.035] px-1.5 py-0.5 text-[9px] text-slate-400"
                    >
                      {signal}
                    </span>
                  ))}
                </div>
                <div className="mt-2.5 grid grid-cols-5 gap-1">
                  {[0, 1, 2, 3, 4].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={rubric[category.key] === value}
                      aria-label={`${category.label}: ${value} ${DESIGN_SCORE_LABELS[value]}`}
                      title={DESIGN_SCORE_LABELS[value]}
                      onClick={() => onScore(category.key, value)}
                      className={cn(
                        'cursor-pointer rounded-md border py-1 font-mono text-[11px] transition-colors',
                        rubric[category.key] === value
                          ? 'border-accent/70 bg-accent/20 text-white'
                          : 'border-panel-border text-muted hover:border-slate-500 hover:text-slate-200',
                      )}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'probes' && (
        <div style={{ zoom: textScale }} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Interviewer probes
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Answer out loud before revealing the next one.
              </p>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-muted">
              {revealed}/{followUps.length}
            </span>
          </div>

          {followUps.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-panel-border px-3 py-4 text-xs text-muted">
              No probes for this problem yet.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {followUps.slice(0, revealed).map((probe, index) => (
                <div
                  key={probe}
                  className="rounded-xl border border-panel-border bg-white/[0.02] px-3 py-2.5"
                >
                  <span className="font-mono text-[10px] text-accent">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">{probe}</p>
                </div>
              ))}
              {revealed < followUps.length ? (
                <button
                  type="button"
                  onClick={onRevealNext}
                  className="w-full cursor-pointer rounded-xl border border-accent/30 bg-accent/[0.06] px-3 py-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent/[0.12]"
                >
                  Reveal probe {revealed + 1} →
                </button>
              ) : (
                <p className="px-1 py-2 text-center text-[10px] text-emerald-300">
                  All probes revealed
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'attempts' && (
        <div style={{ zoom: textScale }} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            Previous attempts
          </p>
          {attempts.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-panel-border px-3 py-4 text-xs leading-relaxed text-muted">
              No attempts yet. Finish the framework, score the rubric, then log your first attempt.
            </p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {attempts.map((attempt) => {
                const attemptTotal = attempt.designReview
                  ? rubricTotal(attempt.designReview.rubric)
                  : null;
                return (
                  <div
                    key={attempt.id}
                    className="rounded-xl border border-panel-border bg-white/[0.015] px-3 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-200">
                          {formatDisplay(attempt.studyDate)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <OutcomeBadge outcome={attempt.outcome} />
                          {attempt.durationSeconds !== null && (
                            <span className="text-[10px] text-muted tabular-nums">
                              {formatDurationLabel(attempt.durationSeconds)}
                            </span>
                          )}
                        </div>
                      </div>
                      {attemptTotal !== null && (
                        <span className="shrink-0 rounded-lg bg-accent/10 px-2 py-1 font-mono text-[10px] text-accent">
                          {attemptTotal}/{DESIGN_RUBRIC_MAX}
                        </span>
                      )}
                    </div>
                    {attempt.designReview && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {DESIGN_RUBRIC.map((category) => (
                          <span
                            key={category.key}
                            className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-muted"
                          >
                            {category.short[0]} {attempt.designReview?.rubric[category.key]}
                          </span>
                        ))}
                        <span className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-muted">
                          {attempt.designReview.phasesCompleted}/{attempt.designReview.frameworkVersion === 2 ? 9 : 7} phases
                        </span>
                      </div>
                    )}
                    {attempt.notes && (
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                        {attempt.notes}
                      </p>
                    )}
                    {attempt.hasScene && (
                      <button
                        type="button"
                        disabled={loadingAttemptId !== null}
                        onClick={() => onLoadAttempt(attempt)}
                        className="mt-2 cursor-pointer rounded-lg border border-panel-border px-2 py-1 text-[10px] text-slate-300 transition-colors hover:border-accent/60 hover:text-accent disabled:cursor-default disabled:opacity-40"
                      >
                        {loadingAttemptId === attempt.id ? 'Loading sketch…' : 'Load sketch'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
