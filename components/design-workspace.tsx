'use client';

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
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
import { cn } from '@/lib/cn';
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

const LEFT_STORAGE_KEY = 'leetanki:design-left-rail';
const RIGHT_STORAGE_KEY = 'leetanki:design-right-rail';
const LEFT_VISIBLE_KEY = 'leetanki:design-left-visible';
const RIGHT_VISIBLE_KEY = 'leetanki:design-right-visible';
const DEFAULT_LEFT = 0.24;
const DEFAULT_RIGHT = 0.26;
const MIN_RAIL = 0.16;
const MAX_RAIL = 0.34;
const MIN_CENTER = 0.32;

type MobileView = 'problem' | 'framework' | 'board' | 'review';
type Dragging = 'left' | 'right' | null;

function subscribeToStorage(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function readPreference(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function usePaneVisibility(key: string) {
  const stored = useSyncExternalStore(subscribeToStorage, () => readPreference(key), () => null);
  const [override, setOverride] = useState<boolean | null>(null);
  const visible = override ?? stored !== '0';
  const toggle = () => {
    const next = !visible; setOverride(next);
    try { window.localStorage.setItem(key, next ? '1' : '0'); } catch { /* Keep toggling usable without storage. */ }
  };
  return [visible, toggle] as const;
}

function parseRatio(raw: string | null, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value >= MIN_RAIL && value <= MAX_RAIL ? value : fallback;
}

export function DesignWorkspace({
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
  const leftPaneId = useId(), rightPaneId = useId();
  const [leftVisible, toggleLeftVisible] = usePaneVisibility(LEFT_VISIBLE_KEY);
  const [rightVisible, toggleRightVisible] = usePaneVisibility(RIGHT_VISIBLE_KEY);
  const [leftTextSize, changeLeftTextSize] = usePaneTextSize('leetanki:design-left-text-size');
  const [rightTextSize, changeRightTextSize] = usePaneTextSize('leetanki:design-right-text-size');
  const latestReview = attempts.find((attempt) => attempt.designReview)?.designReview ?? null;
  const [leftTab, setLeftTab] = useState<'problem' | 'framework'>('problem');
  const [mobileView, setMobileView] = useState<MobileView>('problem');
  const [showLog, setShowLog] = useState(false);
  const [logNote, setLogNote] = useState('');
  const [justLogged, setJustLogged] = useState(false);
  const [loadingAttemptId, setLoadingAttemptId] = useState<number | null>(null);
  const [clearSignal, setClearSignal] = useState(0);

  const storedLeft = useSyncExternalStore(
    subscribeToStorage,
    () => window.localStorage.getItem(LEFT_STORAGE_KEY),
    () => null,
  );
  const storedRight = useSyncExternalStore(
    subscribeToStorage,
    () => window.localStorage.getItem(RIGHT_STORAGE_KEY),
    () => null,
  );
  const [draggedLeft, setDraggedLeft] = useState<number | null>(null);
  const [draggedRight, setDraggedRight] = useState<number | null>(null);
  const [dragging, setDragging] = useState<Dragging>(null);
  const leftRatio = draggedLeft ?? parseRatio(storedLeft, DEFAULT_LEFT);
  const rightRatio = draggedRight ?? parseRatio(storedRight, DEFAULT_RIGHT);
  const splitRef = useRef<HTMLDivElement | null>(null);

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
  const latestSceneRef = useRef<unknown>(null);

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

  const onDividerPointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
    side: Exclude<Dragging, null>,
  ) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(side);
  };

  const onDividerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !splitRef.current) return;
    const rect = splitRef.current.getBoundingClientRect();
    if (rect.width === 0) return;
    if (dragging === 'left') {
      const max = Math.min(MAX_RAIL, 1 - (rightVisible ? rightRatio : 0) - MIN_CENTER);
      const next = Math.min(max, Math.max(MIN_RAIL, (event.clientX - rect.left) / rect.width));
      setDraggedLeft(next);
    } else {
      const max = Math.min(MAX_RAIL, 1 - (leftVisible ? leftRatio : 0) - MIN_CENTER);
      const next = Math.min(max, Math.max(MIN_RAIL, (rect.right - event.clientX) / rect.width));
      setDraggedRight(next);
    }
  };

  const onDividerPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragging === 'left') {
      window.localStorage.setItem(LEFT_STORAGE_KEY, String(leftRatio));
    } else if (dragging === 'right') {
      window.localStorage.setItem(RIGHT_STORAGE_KEY, String(rightRatio));
    }
    setDragging(null);
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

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
    if (loaded.ok) setMobileView('board');
    return loaded;
  }, []);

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
          <button type="button" aria-controls={leftPaneId} aria-expanded={leftVisible} onClick={toggleLeftVisible} className="hidden cursor-pointer items-center rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-accent/60 hover:text-accent lg:inline-flex">{leftVisible ? 'Hide left pane' : 'Show left pane'}</button>
          <button type="button" aria-controls={rightPaneId} aria-expanded={rightVisible} onClick={toggleRightVisible} className="hidden cursor-pointer items-center rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-accent/60 hover:text-accent lg:inline-flex">{rightVisible ? 'Hide right pane' : 'Show right pane'}</button>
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

      <div className="flex items-center gap-1 lg:hidden" role="tablist" aria-label="Workspace panes">
        {(['problem', 'framework', 'board', 'review'] as const).map((view) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={mobileView === view}
            onClick={() => {
              setMobileView(view);
              if (view === 'problem' || view === 'framework') setLeftTab(view);
            }}
            className={cn(
              'cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors',
              mobileView === view
                ? 'bg-accent/20 text-accent'
                : 'text-muted hover:text-slate-200',
            )}
          >
            {view}
          </button>
        ))}
      </div>

      <div ref={splitRef} className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <section
          id={leftPaneId}
          aria-label="Problem and framework"
          style={{ width: `${leftRatio * 100}%` }}
          className={cn(
            'flex min-h-0 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel max-lg:w-full!',
            mobileView !== 'problem' && mobileView !== 'framework' && 'max-lg:hidden',
            'lg:mr-3 lg:min-w-[225px] lg:shrink-0',
            !leftVisible && 'lg:hidden',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border px-2 py-1.5">
            <div className="hidden min-w-0 flex-1 basis-28 items-center gap-1 lg:flex">{(['problem', 'framework'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={leftTab === tab}
                onClick={() => setLeftTab(tab)}
                className={cn(
                  'flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-medium capitalize transition-colors',
                  leftTab === tab
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted hover:bg-white/[0.03] hover:text-slate-200',
                )}
              >
                {tab}
              </button>
            ))}</div>
            <span className="text-xs text-muted lg:hidden">Text size</span>
            <PaneTextSizeControls pane="left" size={leftTextSize} onChange={changeLeftTextSize} />
          </div>
          {leftTab === 'problem' ? (
            <DesignProblemPane
              textScale={leftTextSize / 100}
              description={description}
              referenceImages={referenceImages}
              followUpCount={followUps.length}
              unlocked={unlocked}
            />
          ) : (
            <DesignFrameworkPane
              textScale={leftTextSize / 100}
              state={{
                activeIndex: activePhase,
                phaseSeconds,
                running: phaseRunning,
                completed: completedPhases,
                deliverables,
              }}
              onSelect={selectPhase}
              onToggleDeliverable={toggleDeliverable}
              onStart={startPhase}
              onPause={() => setPhaseRunning(false)}
              onNext={nextPhase}
            />
          )}
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem pane"
          onPointerDown={(event) => onDividerPointerDown(event, 'left')}
          onPointerMove={onDividerPointerMove}
          onPointerUp={onDividerPointerUp}
          className={cn(
            'hidden w-1.5 shrink-0 cursor-col-resize touch-none rounded-full transition-colors',
            leftVisible && 'lg:block',
            dragging === 'left' ? 'bg-accent/70' : 'bg-panel-border hover:bg-accent/40',
          )}
        />

        <section
          aria-label="Whiteboard"
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col',
            mobileView !== 'board' && 'max-lg:hidden',
          )}
        >
          <DesignBoard
            ref={boardRef}
            problemId={problemId}
            initialScene={initialScene}
            initialVersion={initialBoardVersion}
            className="min-h-0 flex-1"
            clearSignal={clearSignal}
            onSceneChange={(scene) => {
              latestSceneRef.current = scene;
            }}
          />
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize review pane"
          onPointerDown={(event) => onDividerPointerDown(event, 'right')}
          onPointerMove={onDividerPointerMove}
          onPointerUp={onDividerPointerUp}
          className={cn(
            'hidden w-1.5 shrink-0 cursor-col-resize touch-none rounded-full transition-colors lg:mx-3',
            rightVisible && 'lg:block',
            dragging === 'right' ? 'bg-accent/70' : 'bg-panel-border hover:bg-accent/40',
          )}
        />

        <section
          id={rightPaneId}
          aria-label="Review"
          style={{ width: `${rightRatio * 100}%` }}
          className={cn(
            'flex min-h-0 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel max-lg:w-full!',
            mobileView !== 'review' && 'max-lg:hidden',
            'lg:min-w-[250px] lg:shrink-0',
            !rightVisible && 'lg:hidden',
          )}
        >
          <DesignReviewPane
            textScale={rightTextSize / 100}
            textSizeControls={<PaneTextSizeControls pane="right" size={rightTextSize} onChange={changeRightTextSize} />}
            rubric={rubric}
            rubricTouched={rubricTouched}
            latestReview={latestReview}
            onScore={score}
            onResetRubric={resetRubric}
            followUps={followUps}
            revealed={revealed}
            onRevealNext={() => setRevealed((value) => Math.min(followUps.length, value + 1))}
            attempts={attempts}
            loadingAttemptId={loadingAttemptId}
            onLoadAttempt={(attempt) => void loadScene(attempt.id, attempt.studyDate)}
          />
        </section>
      </div>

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
