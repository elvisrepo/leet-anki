import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DifficultyBadge, OutcomeBadge, PremiumBadge, StatusBadge } from '@/components/badges';
import { AttemptReplay } from '@/components/attempt-replay';
import { AttemptCode } from '@/components/attempt-code';
import { AttemptSketch } from '@/components/attempt-sketch';
import { DesignBoard } from '@/components/design-board';
import { DesignSession } from '@/components/design-session';
import { NotesForm } from '@/components/notes-form';
import { RatePanel } from '@/components/rate-panel';
import { Card, CardTitle, EmptyState } from '@/components/ui';
import {
  formatDisplay,
  relativeDayLabel,
  todayInTz,
} from '@/lib/dates';
import { getProblemDetail, getSettings } from '@/lib/queries';
import { formatDurationLabel } from '@/lib/solve-timer';

export const dynamic = 'force-dynamic';

export default async function ProblemPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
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
          {!isDesign && detail.leetcodeUrl && (
            <Link
              href={`/problems/${slug}/solve`}
              className="rounded-lg bg-accent/90 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent"
            >
              Solve
            </Link>
          )}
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

      {isDesign && (
        <Card>
          <CardTitle>Whiteboard</CardTitle>
          <DesignBoard problemId={detail.id} initialScene={detail.boardScene} />
          <p className="mt-2 text-xs text-muted">
            Draw the architecture here while you work through the phases — the board autosaves.
          </p>
        </Card>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>{isDesign ? 'Practice session' : 'Log an attempt'}</CardTitle>
            {isDesign ? (
              <DesignSession problemId={detail.id} followUps={detail.interviewPrompts} />
            ) : (
              <RatePanel problemId={detail.id} />
            )}
          </Card>

          <Card>
            <CardTitle>Notes</CardTitle>
            <NotesForm
              design={isDesign}
              problemId={detail.id}
              initial={{
                keyInsight: detail.keyInsight ?? '',
                commonMistake: detail.commonMistake ?? '',
                notes: detail.notes ?? '',
              }}
            />
          </Card>

          <Card>
            <CardTitle>Attempt history</CardTitle>
            {detail.history.length === 0 ? (
              <EmptyState>No attempts yet. Solve it, then log the outcome above.</EmptyState>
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
                    {attempt.notes && (
                      <span className="min-w-0 flex-1 basis-40 text-sm text-slate-300">
                        {attempt.notes}
                      </span>
                    )}
                    <span className="ml-auto flex shrink-0 items-center gap-2">
                      {attempt.recordingId !== null && (
                        <AttemptReplay
                          recordingId={attempt.recordingId}
                          durationSeconds={attempt.recordingDurationSeconds}
                          mimeType={attempt.recordingMimeType}
                        />
                      )}
                      {attempt.hasCode && <AttemptCode attemptId={attempt.id} />}
                      {attempt.hasScene && <AttemptSketch attemptId={attempt.id} />}
                    </span>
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
