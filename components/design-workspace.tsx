'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { DesignDockProvider } from './design-dock-provider';
import { DockPaneSurface, useWorkspaceDock } from './workspace/dock-context';
import { fetchAttemptScene } from '@/app/actions';
import { DifficultyBadge } from '@/components/badges';
import { AttemptHistoryMenu } from '@/components/attempt-history-menu';
import { DesignBoard, type DesignBoardHandle } from '@/components/design-board';
import { DesignFrameworkPane } from '@/components/design-framework-pane';
import { DesignProblemPane } from '@/components/design-problem-pane';
import { DesignReviewPane } from '@/components/design-review-pane';
import { PaneTextSizeControls, usePaneTextSize } from '@/components/pane-text-size';
import { RatePanel } from '@/components/rate-panel';
import { SolveTimer, type SolveTimerHandle } from '@/components/solve-timer';
import { VideoRecorder, type VideoRecorderHandle } from '@/components/video-recorder';
import type { AttemptSnapshotSummary, DesignAttemptSummary } from '@/lib/attempts';
import { formatDisplay } from '@/lib/dates';
import {
  composeDesignNote,
  createRubricScores,
  DESIGN_PHASES,
  type DesignPhase,
  type DesignReferenceImage,
  type DesignRubricKey,
  type DesignRubricScores,
} from '@/lib/design';
import type { Difficulty } from '@/lib/db/schema';

const DesignDockWorkspace = dynamic(() => import('./workspace/dock-workspace').then(module => module.DockLayoutWorkspace), { ssr: false });

export function DesignWorkspace(props: Parameters<typeof DesignWorkspaceInner>[0]) {
  return <DesignDockProvider key={props.problemId} problemId={props.problemId}><DesignWorkspaceInner {...props} /></DesignDockProvider>;
}

function DesignWorkspaceInner({
  problemId,
  slug,
  title,
  difficulty,
  topicName,
  description,
  referenceImages,
  initialScene,
  initialBoardVersion,
  followUps,
  attempts,
}: {
  problemId: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  topicName: string;
  description: string | null;
  referenceImages: DesignReferenceImage[];
  initialScene: unknown;
  initialBoardVersion?: string;
  followUps: string[];
  attempts: DesignAttemptSummary[];
}) {
  const dock = useWorkspaceDock();
  const { setGuard } = dock;
  const [leftTextSize, changeLeftTextSize] = usePaneTextSize('leetanki:design-left-text-size');
  const [rightTextSize, changeRightTextSize] = usePaneTextSize('leetanki:design-right-text-size');
  const latestReview = attempts.find((attempt) => attempt.designReview)?.designReview ?? null;
  const [showLog, setShowLog] = useState(false);
  const [logNote, setLogNote] = useState('');
  const [justLogged, setJustLogged] = useState(false);
  const [loadingAttemptId, setLoadingAttemptId] = useState<number | null>(null);
  const [clearSignal, setClearSignal] = useState(0);

  const [activePhase, setActivePhase] = useState(0);
  const [phaseSeconds, setPhaseSeconds] = useState<number[]>(() =>
    DESIGN_PHASES.map(() => 0),
  );
  const [phaseRunning, setPhaseRunning] = useState(false);
  const [completedPhases, setCompletedPhases] = useState<Set<number>>(() => new Set());
  const [deliverables, setDeliverables] = useState<Set<string>>(() => new Set());

  const [rubric, setRubric] = useState<DesignRubricScores>(() =>
    latestReview ? { ...latestReview.rubric } : createRubricScores(),
  );
  const [rubricTouched, setRubricTouched] = useState(false);
  const [revealed, setRevealed] = useState(0);

  const timerRef = useRef<SolveTimerHandle | null>(null);
  const recorderRef = useRef<VideoRecorderHandle | null>(null);
  const boardRef = useRef<DesignBoardHandle | null>(null);
  const latestSceneRef = useRef<unknown>(initialScene);
  useEffect(() => { setGuard(async () => await boardRef.current?.flush() !== false); return () => setGuard(null); }, [setGuard]);

  useEffect(() => {
    if (!phaseRunning) return;
    const timer = setInterval(() => {
      setPhaseSeconds((previous) =>
        previous.map((seconds, index) => (index === activePhase ? seconds + 1 : seconds)),
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [activePhase, phaseRunning]);

  useEffect(() => {
    if (!justLogged) return;
    const timer = setTimeout(() => setJustLogged(false), 8000);
    return () => clearTimeout(timer);
  }, [justLogged]);

  useEffect(() => {
    if (!showLog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowLog(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLog]);

  const startPhase = () => {
    setPhaseRunning(true);
    timerRef.current?.startIfIdle();
  };

  const selectPhase = (index: number) => {
    if (index === activePhase) return;
    setPhaseRunning(false);
    setActivePhase(index);
  };

  const nextPhase = () => {
    setCompletedPhases((previous) => {
      const next = new Set(previous);
      next.add(activePhase);
      return next;
    });
    if (activePhase + 1 >= DESIGN_PHASES.length) {
      setPhaseRunning(false);
    } else {
      setActivePhase((index) => index + 1);
    }
  };

  const toggleDeliverable = (phase: DesignPhase, deliverable: string) => {
    const key = `${phase.key}:${deliverable}`;
    setDeliverables((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const score = (key: DesignRubricKey, value: number) => {
    setRubricTouched(true);
    setRubric((previous) => ({ ...previous, [key]: value }));
  };

  const resetRubric = () => {
    setRubric(latestReview ? { ...latestReview.rubric } : createRubricScores());
    setRubricTouched(false);
  };

  const loadScene = useCallback(async (attemptId: number, studyDate: string) => {
    if (
      !window.confirm(
        `Replace the current board with the sketch from ${formatDisplay(studyDate)}? Your current sketch will be overwritten.`,
      )
    ) {
      return { ok: false };
    }
    setLoadingAttemptId(attemptId);
    const result = await fetchAttemptScene(attemptId);
    if (!result.ok) {
      setLoadingAttemptId(null);
      return result;
    }
    const board = boardRef.current;
    if (!board) {
      setLoadingAttemptId(null);
      return { ok: false, error: 'The board is not ready yet.' };
    }
    const loaded = await board.loadScene(result.scene);
    setLoadingAttemptId(null);
    if (loaded.ok) dock.open('board');
    return loaded;
  }, [dock]);

  const openLog = () => {
    const timerSeconds = timerRef.current?.getElapsedSeconds();
    const phaseTotal = phaseSeconds.reduce((total, seconds) => total + seconds, 0);
    setLogNote(
      composeDesignNote({
        elapsedSeconds: timerSeconds ?? phaseTotal,
        phasesCompleted: completedPhases.size,
        totalPhases: DESIGN_PHASES.length,
        rubricScores: rubric,
      }),
    );
    setShowLog(true);
  };

  const historyAttempts: AttemptSnapshotSummary[] = attempts.map((attempt) => ({
    id: attempt.id,
    studyDate: attempt.studyDate,
    attemptedAt: attempt.attemptedAt,
    outcome: attempt.outcome,
    hasCode: false,
    hasScene: attempt.hasScene,
  }));

  const unlocked = attempts.length > 0 || justLogged;

  return (
    <div data-design-workspace className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href={`/problems/${slug}`}
          className="rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
        >
          ← Problem
        </Link>
        <h1 className="text-lg font-semibold tracking-tight text-white">{title}</h1>
        <DifficultyBadge difficulty={difficulty} />
        <span className="text-xs text-muted">{topicName}</span>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <AttemptHistoryMenu
            attempts={historyAttempts}
            kind="scene"
            label="History"
            onLoad={(attempt) => loadScene(attempt.id, attempt.studyDate)}
          />
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Clear the board? The current sketch will be erased.')) {
                setClearSignal((value) => value + 1);
              }
            }}
            className="cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-rose-500/60 hover:text-rose-300"
          >
            Clear board
          </button>
          <SolveTimer
            key={`timer-${problemId}`}
            ref={timerRef}
            problemId={problemId}
            presets={[30, 40, 45]}
            defaultMinutes={40}
            timerLabel="Design session timer"
            expiredHint="Time target reached — wrap up the tradeoffs and log the attempt."
          />
          <VideoRecorder
            key={`recorder-${problemId}`}
            ref={recorderRef}
            problemId={problemId}
            onRecordingStart={() => timerRef.current?.startIfIdle()}
          />
          <button
            type="button"
            onClick={openLog}
            className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#7a6bf0]"
          >
            Log attempt
          </button>
        </div>
      </div>

      {justLogged && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-1.5 text-xs text-emerald-300">
          <span>Attempt logged — reference designs are unlocked.</span>
          <button
            type="button"
            onClick={() => setJustLogged(false)}
            className="cursor-pointer text-[10px] text-emerald-300/70 hover:text-emerald-200"
          >
            Dismiss
          </button>
        </div>
      )}

      <div hidden>
        <DockPaneSurface id="problem"><div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 items-center justify-end gap-2 border-b border-panel-border px-2 py-1.5">
            <PaneTextSizeControls pane="left" size={leftTextSize} onChange={changeLeftTextSize} />
          </div>
          <DesignProblemPane textScale={leftTextSize / 100} description={description} referenceImages={referenceImages} followUpCount={followUps.length} unlocked={unlocked} />
        </div></DockPaneSurface>
        <DockPaneSurface id="framework"><DesignFrameworkPane
          textScale={leftTextSize / 100}
          state={{ activeIndex: activePhase, phaseSeconds, running: phaseRunning, completed: completedPhases, deliverables }}
          onSelect={selectPhase} onToggleDeliverable={toggleDeliverable} onStart={startPhase}
          onPause={() => setPhaseRunning(false)} onNext={nextPhase}
        /></DockPaneSurface>
        <DockPaneSurface id="board"><DesignBoard
          ref={boardRef} problemId={problemId} initialScene={initialScene} initialVersion={initialBoardVersion}
          className="min-h-0 flex-1" clearSignal={clearSignal}
          onSceneChange={scene => { latestSceneRef.current = scene; }}
        /></DockPaneSurface>
        <DockPaneSurface id="review"><DesignReviewPane
          textScale={rightTextSize / 100}
          textSizeControls={<PaneTextSizeControls pane="right" size={rightTextSize} onChange={changeRightTextSize} />}
          rubric={rubric} rubricTouched={rubricTouched} latestReview={latestReview} onScore={score} onResetRubric={resetRubric}
          followUps={followUps} revealed={revealed} onRevealNext={() => setRevealed(value => Math.min(followUps.length, value + 1))}
          attempts={attempts} loadingAttemptId={loadingAttemptId} onLoadAttempt={attempt => void loadScene(attempt.id, attempt.studyDate)}
        /></DockPaneSurface>
      </div>
      <DesignDockWorkspace />

      {showLog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Log design attempt"
          onClick={() => setShowLog(false)}
          className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:items-center"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="my-auto w-full max-w-2xl rounded-2xl border border-panel-border bg-panel p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Log design attempt</h2>
                <p className="mt-1 text-xs text-muted">
                  The note combines the timer, completed phases, and rubric. Edit it before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLog(false)}
                className="cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <div className="mt-4">
              <RatePanel
                key={`design-log-${logNote}`}
                problemId={problemId}
                initialNote={logNote}
                noteRows={3}
                notePlaceholder="Design attempt notes (auto-filled — edit freely)"
                getScene={() => latestSceneRef.current ?? undefined}
                getDurationSeconds={() => timerRef.current?.getElapsedSeconds()}
                getRecordingId={() =>
                  recorderRef.current?.getRecordingId() ?? Promise.resolve({ id: null })
                }
                getDesignReview={() => ({
                  rubric,
                  frameworkVersion: 2,
                  phaseTimes: phaseSeconds,
                  phasesCompleted: completedPhases.size,
                })}
                onLogged={() => {
                  setShowLog(false);
                  setJustLogged(true);
                  timerRef.current?.stop();
                  recorderRef.current?.clearAfterLog();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
