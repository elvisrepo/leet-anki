import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DifficultyBadge, OutcomeBadge, PremiumBadge, StatusBadge } from '@/components/badges';
import { AttemptReplay } from '@/components/attempt-replay';
import { AttemptCode } from '@/components/attempt-code';
import { AttemptSketch } from '@/components/attempt-sketch';
import { AttemptInsights } from '@/components/attempt-insights';
import { MistakeCapture, MistakePanel } from '@/components/mistakes';
import { NotesForm } from '@/components/notes-form';
import { RatePanel } from '@/components/rate-panel';
import { Card, CardTitle, EmptyState } from '@/components/ui';
import {
  formatDisplay,
  relativeDayLabel,
  todayInTz,
} from '@/lib/dates';
import { DESIGN_RUBRIC_MAX, rubricTotal } from '@/lib/design';
import { getProblemDetail, getSettings } from '@/lib/queries';
import { formatDurationLabel } from '@/lib/solve-timer';

export const dynamic = 'force-dynamic';

export default async function ProblemPage({
  params, searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ focus?: string }>;
}) {
  const { slug } = await params;
  const focus = (await searchParams).focus;
  const [detail, appSettings] = await Promise.all([getProblemDetail(slug), getSettings()]);
  if (!detail) notFound();

  const today = todayInTz(appSettings.timezone);
  const isDesign = detail.track === 'design';

  return (
    <div className="space-y-6">
      <Link href="/problems" className="text-xs text-muted hover:text-slate-200">
        ← All problems
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-white">{detail.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <DifficultyBadge difficulty={detail.difficulty} />
            <StatusBadge status={detail.status} />
            {detail.isPremium && <PremiumBadge />}
            <span className="text-sm text-muted">{detail.topicName}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isDesign ? (
            <Link
              href={`/problems/${slug}/design`}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#7a6bf0]"
            >
              Practice design →
            </Link>
          ) : detail.leetcodeUrl ? (
            <Link
              href={`/problems/${slug}/solve`}
              className="rounded-lg bg-accent/90 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent"
            >
              Solve
            </Link>
          ) : null}
          {detail.leetcodeUrl && (
            <a
              href={detail.leetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
            >
              LeetCode ↗
            </a>
          )}
          {detail.neetcodeUrl && (
            <a
              href={detail.neetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
            >
              NeetCode ↗
            </a>
          )}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {isDesign ? (
            <Card className="border-accent/30 bg-gradient-to-br from-accent/[0.09] to-transparent">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-xl">
                  <CardTitle className="mb-1">Practice workspace</CardTitle>
                  <p className="text-sm leading-relaxed text-slate-300">
                    Scope the problem, work the 40-minute delivery framework, draw on the
                    whiteboard, and score the four rubric dimensions — all in one place.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
                    <span className="rounded-full bg-white/[0.05] px-2 py-1">7 phases</span>
                    <span className="rounded-full bg-white/[0.05] px-2 py-1">Autosaved board</span>
                    <span className="rounded-full bg-white/[0.05] px-2 py-1">Structured rubric</span>
                  </div>
                </div>
                <Link
                  href={`/problems/${slug}/design`}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#7a6bf0]"
                >
                  Open workspace →
                </Link>
              </div>
            </Card>
          ) : (
            <Card>
              <CardTitle>Log an attempt</CardTitle>
              <RatePanel problemId={detail.id} />
            </Card>
          )}

          <div id="problem-notes" className="scroll-mt-6"><Card>
            <CardTitle>Notes</CardTitle>
            <NotesForm
              design={isDesign}
              problemId={detail.id}
              initial={{
                keyInsight: detail.keyInsight ?? '',
                commonMistake: detail.commonMistake ?? '',
                notes: detail.notes ?? '', notesFormat: detail.notesFormat ?? 'plain',
              }}
            />
          </Card></div>

          <Card><MistakePanel key={focus || "default"} problemId={detail.id} initialShowResolved={focus?.startsWith("mistake:")} focusId={focus?.startsWith("mistake:") && /^[a-f0-9-]{36}$/i.test(focus.slice(8)) ? focus.slice(8) : undefined} /></Card>

          <Card>
            <CardTitle>Attempt history</CardTitle>
            {detail.history.length === 0 ? (
              <EmptyState>
                {isDesign
                  ? 'No attempts yet. Open the workspace and log your first attempt.'
                  : 'No attempts yet. Solve it, then log the outcome above.'}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-panel-border">
                {detail.history.map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2.5"
                  >
                    <span className="w-28 shrink-0 text-xs whitespace-nowrap text-muted">
                      {formatDisplay(attempt.studyDate)}
                    </span>
                    <OutcomeBadge outcome={attempt.outcome} />
                    {(attempt.durationSeconds !== null ||
                      attempt.recordingDurationSeconds !== null) && (
                      <span
                        className="shrink-0 text-xs text-muted tabular-nums"
                        title={
                          attempt.durationSeconds !== null ? 'Time spent' : 'Recording length'
                        }
                      >
                        {formatDurationLabel(
                          attempt.durationSeconds ?? attempt.recordingDurationSeconds ?? 0,
                        )}
                      </span>
                    )}
                    {attempt.designReview && (
                      <span className="shrink-0 rounded bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] text-accent">
                        {rubricTotal(attempt.designReview.rubric)}/{DESIGN_RUBRIC_MAX}
                      </span>
                    )}
                    {attempt.notes && (
                      <span className="min-w-0 flex-1 basis-40 text-sm text-slate-300">
                        {attempt.notes}
                      </span>
                    )}
                    <div className="ml-auto flex min-w-0 flex-wrap items-start gap-2">
                      {attempt.recordingId !== null && (
                        <AttemptReplay
                          recordingId={attempt.recordingId}
                          durationSeconds={attempt.recordingDurationSeconds}
                          mimeType={attempt.recordingMimeType}
                        />
                      )}
                      <MistakeCapture problemId={detail.id} attemptId={attempt.id} label="Capture mistake" />
                      {attempt.hasCode && <AttemptCode attemptId={attempt.id} />}
                      {attempt.hasScene && <AttemptSketch attemptId={attempt.id} />}
                      {attempt.hasCode && !isDesign && <AttemptInsights attemptId={attempt.id} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardTitle>Schedule</CardTitle>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Next review</dt>
                <dd className="text-slate-100">{relativeDayLabel(detail.nextReviewDate, today)}</dd>
              </div>
              {detail.nextReviewDate && (
                <div className="flex justify-between">
                  <dt className="text-muted">Scheduled on</dt>
                  <dd className="text-slate-300">{formatDisplay(detail.nextReviewDate)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Success streak</dt>
                <dd className="text-slate-100 tabular-nums">{detail.successStreak}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Total attempts</dt>
                <dd className="text-slate-100 tabular-nums">{detail.totalAttempts}</dd>
              </div>
              {detail.lastOutcome && (
                <div className="flex items-center justify-between">
                  <dt className="text-muted">Last outcome</dt>
                  <dd>
                    <OutcomeBadge outcome={detail.lastOutcome} />
                  </dd>
                </div>
              )}
            </dl>
          </Card>

          <Card>
            <CardTitle>Patterns</CardTitle>
            <div className="flex flex-wrap gap-2">
              {detail.patternTags.length === 0 ? (
                <span className="text-sm text-muted">No tags</span>
              ) : (
                detail.patternTags.map((tag) => (
                  <Link
                    key={tag}
                    href={`/problems?q=${encodeURIComponent(tag)}`}
                    className="rounded-full bg-white/5 px-2.5 py-1 text-xs text-slate-300 transition-colors hover:bg-white/10"
                  >
                    {tag}
                  </Link>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
