'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { logAttempt, type LogAttemptResult } from '@/app/actions';
import type { VideoRecordingSelection } from '@/components/video-recorder';
import { MistakeCapture } from './mistakes';
import { OutcomeButtons, OUTCOME_META } from './outcome-buttons';
import type { Outcome } from '@/lib/db/schema';
import type { DesignReview } from '@/lib/design';



export function RatePanel({
  problemId,
  getScene,
  getCode,
  getDurationSeconds,
  getRecordingId,
  getDesignReview,
  initialNote = '',
  noteRows,
  notePlaceholder = 'Optional note for this attempt (what tripped you up?)',
  onLogged,
}: {
  problemId: number;
  getScene?: () => unknown;
  getCode?: () => string | undefined;
  getDurationSeconds?: () => number | undefined;
  getRecordingId?: () => Promise<VideoRecordingSelection>;
  getDesignReview?: () => DesignReview | undefined;
  initialNote?: string;
  noteRows?: number;
  notePlaceholder?: string;
  onLogged?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState(initialNote);
  const [result, setResult] = useState<LogAttemptResult | null>(null);

  const log = (outcome: Outcome) => {
    startTransition(async () => {
      try {
        let recordingId: number | undefined;
        if (getRecordingId) {
          const recording = await getRecordingId();
          if (recording.error) {
            setResult({ ok: false, error: recording.error });
            return;
          }
          recordingId = recording.id ?? undefined;
        }
        const scene = getScene?.();
        const code = getCode?.();
        const durationSeconds = getDurationSeconds?.();
        const designReview = getDesignReview?.();
        const res = await logAttempt({
          problemId,
          outcome,
          note,
          scene,
          code,
          durationSeconds,
          recordingId,
          designReview,
        });
        setResult(res);
        if (res.ok) {
          onLogged?.();
          setNote('');
          router.refresh();
        }
      } catch {
        setResult({ ok: false, error: 'Could not prepare the video recording. Try again.' });
      }
    });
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
      const index = ['1', '2', '3', '4'].indexOf(event.key);
      if (index >= 0 && !pending) {
        event.preventDefault();
        log(OUTCOME_META[index].outcome);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, note]);

  return (
    <div>
      <OutcomeButtons pending={pending} onRate={log} />

      {noteRows ? (
        <textarea
          rows={noteRows}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={notePlaceholder}
          className="mt-3 w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
        />
      ) : (
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={notePlaceholder}
          className="mt-3 w-full rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
        />
      )}

      {result &&
        (result.ok ? (
          <p className="mt-3 text-sm text-emerald-400">
            Logged{result.mastered ? ' — mastered!' : ''}. Next review in{' '}
            {result.intervalDays} day{result.intervalDays === 1 ? '' : 's'} ({result.nextReviewDate}).
          </p>
        ) : (
          <p className="mt-3 text-sm text-rose-400">{result.error}</p>
        ))}
      {result?.ok && <div className="mt-3"><MistakeCapture problemId={problemId} attemptId={result.attemptId} /></div>}
    </div>
  );
}
