'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ensureProblemDescription, fetchAttemptScene } from '@/app/actions';
import { VideoRecorder, type VideoRecorderHandle } from '@/components/video-recorder';
import { PracticeDockProvider, PracticePaneSurface, usePracticeDock } from './practice/dock-context';
import { NotesForm, type NotesFormHandle } from './notes-form';
import type { ProblemSolutionHandle } from './problem-solution';
import { DifficultyBadge } from '@/components/badges';
import { AttemptHistoryMenu } from '@/components/attempt-history-menu';
import { AttemptInsights } from '@/components/attempt-insights';
import { DesignBoard, type DesignBoardHandle } from '@/components/design-board';
import { InterviewFramework } from '@/components/interview-framework';
import dynamic from 'next/dynamic';
import { PythonCodePane, type PythonCodePaneHandle } from '@/components/python-code-pane';
import { SolveTimer, type SolveTimerHandle } from '@/components/solve-timer';
import { RatePanel } from '@/components/rate-panel';
import type { AttemptSnapshotSummary } from '@/lib/attempts';
import { cn } from '@/lib/cn';
import { formatDisplay } from '@/lib/dates';
import { cheatsheetsForTag, relatedCheatsheets, type CheatsheetTarget } from '@/lib/interview-cheatsheets';
import type { CheatsheetSelection } from '@/components/interview-cheatsheets';
import type { Difficulty } from '@/lib/db/schema';

const LEFT_TEXT_SIZE_KEY = 'leetanki:solve-left-text-size';
const MIN_LEFT_TEXT_SIZE = 80;
const MAX_LEFT_TEXT_SIZE = 200;

function readStoredLeftTextSize(): string | null {
  try { return window.localStorage.getItem(LEFT_TEXT_SIZE_KEY); } catch { return null; }
}

const SPLIT_STORAGE_KEY = 'leetanki:solve-split';
const CODE_SPLIT_STORAGE_KEY = 'leetanki:solve-code-split';
const CODE_OPEN_STORAGE_KEY = 'leetanki:solve-code-open';
const DEFAULT_RATIO = 0.4;
const MIN_RATIO = 0.2;
const MAX_RATIO = 0.7;
const DEFAULT_CODE_RATIO = 0.46;
const MIN_CODE_RATIO = 0.3;
const MAX_CODE_RATIO = 0.62;

function subscribeToStorage(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function readStoredRatio(): string | null {
  return window.localStorage.getItem(SPLIT_STORAGE_KEY);
}

function parseStoredRatio(raw: string | null): number | null {
  const value = Number(raw);
  return Number.isFinite(value) && value >= MIN_RATIO && value <= MAX_RATIO ? value : null;
}

function readStoredCodeRatio(): string | null {
  return window.localStorage.getItem(CODE_SPLIT_STORAGE_KEY);
}

function parseStoredCodeRatio(raw: string | null): number | null {
  const value = Number(raw);
  return Number.isFinite(value) && value >= MIN_CODE_RATIO && value <= MAX_CODE_RATIO
    ? value
    : null;
}

function readStoredCodeOpen(): string | null {
  return window.localStorage.getItem(CODE_OPEN_STORAGE_KEY);
}

interface DescriptionState {
  status: 'loading' | 'ready' | 'error';
  html: string;
  python3: string | null;
  error: string;
}

const InterviewCheatsheets = dynamic(() => import('@/components/interview-cheatsheets').then((module) => module.InterviewCheatsheets), {
  loading: () => <p className="p-4 text-xs text-muted">Loading cheatsheets…</p>,
});
const InterviewTechniques = dynamic(() => import('@/components/interview-techniques').then((module) => module.InterviewTechniques), {
  loading: () => <p className="p-4 text-xs text-muted">Loading techniques…</p>,
});
const ProblemSolution = dynamic(() => import('@/components/problem-solution').then((module) => module.ProblemSolution), {
  loading: () => <p className="p-4 text-xs text-muted">Loading solution…</p>,
});
const PracticeDockWorkspace = dynamic(() => import('./practice/dock-workspace').then(module => module.PracticeDockWorkspace), { ssr: false });
const PROBLEM_TABS = ['description', 'solution', 'framework', 'techniques', 'cheatsheets'] as const;

export function SolveWorkspace(props: Parameters<typeof SolveWorkspaceInner>[0]) {
  return <PracticeDockProvider key={props.problemId} problemId={props.problemId}><SolveWorkspaceInner {...props} /></PracticeDockProvider>;
}
function SolveWorkspaceInner({
  initialTab = 'description',
  problemId,
  slug,
  title,
  difficulty,
  topicName,
  patternTags = [],
  leetcodeUrl,
  initialSolution,
  solutionCards,
  initialScene,
  initialBoardVersion,
  initialDescription,
  initialCode,
  initialNotes,
  attempts,
}: {
  initialTab?: 'description' | 'solution';
  problemId: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  topicName: string;
  patternTags?: string[];
  leetcodeUrl: string;
  initialSolution: import('@/lib/journal').JournalBlock[];
  solutionCards: import('@/lib/queries').ProblemCard[];
  initialScene: unknown;
  initialBoardVersion?: string;
  initialDescription: { html: string; python3: string | null; fetchedAt: string } | null;
  initialCode: string | null;
  initialNotes?: { keyInsight: string; commonMistake: string; notes: string; notesFormat?: 'plain' | 'markdown' };
  attempts: AttemptSnapshotSummary[];
}) {
  const dock = usePracticeDock();
  const notesRef = useRef<NotesFormHandle | null>(null), solutionRef = useRef<ProblemSolutionHandle | null>(null);
  const [desc, setDesc] = useState<DescriptionState>(() =>
    initialDescription
      ? {
          status: 'ready',
          html: initialDescription.html,
          python3: initialDescription.python3,
          error: '',
        }
      : { status: 'loading', html: '', python3: null, error: '' },
  );
  const storedRatio = useSyncExternalStore(subscribeToStorage, readStoredRatio, () => null);
  const [draggedRatio, setDraggedRatio] = useState<number | null>(null);
  const ratio = draggedRatio ?? parseStoredRatio(storedRatio) ?? DEFAULT_RATIO;
  const [dragging, setDragging] = useState(false);
  const storedCodeRatio = useSyncExternalStore(subscribeToStorage, readStoredCodeRatio, () => null);
  const [draggedCodeRatio, setDraggedCodeRatio] = useState<number | null>(null);
  const codeRatio = draggedCodeRatio ?? parseStoredCodeRatio(storedCodeRatio) ?? DEFAULT_CODE_RATIO;
  const [draggingCode, setDraggingCode] = useState(false);
  const storedCodeOpen = useSyncExternalStore(subscribeToStorage, readStoredCodeOpen, () => null);
  const [codeOpenOverride, setCodeOpenOverride] = useState<boolean | null>(null);
  const codeOpen = codeOpenOverride ?? storedCodeOpen !== '0';
  const [solutionOpened, setSolutionOpened] = useState(initialTab === 'solution');
  const [problemTab, setProblemTab] = useState<(typeof PROBLEM_TABS)[number]>(initialTab);
  const selectedProblemTab = dock.enabled && problemTab === 'solution' ? 'description' : problemTab;
  const [techniquesOpened, setTechniquesOpened] = useState(false);
  const relatedGuides = relatedCheatsheets(topicName, patternTags);
  const [cheatsheetsOpened, setCheatsheetsOpened] = useState(false);
  const [cheatsheetSelection, setCheatsheetSelection] = useState<CheatsheetSelection>(() => ({ ...(relatedGuides[0] ?? { guideId: 'array' }), request: 0 }));
  const selectCheatsheet = (target: CheatsheetTarget) => setCheatsheetSelection((previous) => ({ ...target, request: previous.request + 1 }));
  const openCheatsheet = (target: CheatsheetTarget) => {
    if (dock.enabled) dock.open('problem');
    selectCheatsheet(target); setCheatsheetsOpened(true); setProblemTab('cheatsheets'); setCollapsed(false); setMobileView('description');
  };
  const storedLeftTextSize = useSyncExternalStore(subscribeToStorage, readStoredLeftTextSize, () => null);
  const [leftTextSizeOverride, setLeftTextSizeOverride] = useState<number | null>(null);
  const parsedLeftTextSize = Number(storedLeftTextSize);
  const leftTextSize = leftTextSizeOverride ?? (storedLeftTextSize !== null && Number.isFinite(parsedLeftTextSize)
    ? Math.max(MIN_LEFT_TEXT_SIZE, Math.min(MAX_LEFT_TEXT_SIZE, parsedLeftTextSize)) : 100);
  const changeLeftTextSize = (size: number) => {
    const next = Math.max(MIN_LEFT_TEXT_SIZE, Math.min(MAX_LEFT_TEXT_SIZE, size));
    setLeftTextSizeOverride(next);
    try { window.localStorage.setItem(LEFT_TEXT_SIZE_KEY, String(next)); } catch { /* Keep the control usable when storage is unavailable. */ }
  };
  const leftTextStyle = { zoom: leftTextSize / 100 };
  const [collapsed, setCollapsed] = useState(false);
  const [mobileView, setMobileView] = useState<'description' | 'board' | 'code'>('description');
  useEffect(() => {
    const code = () => { setCodeOpenOverride(true); setMobileView('code'); };
    const block = () => { if (new URLSearchParams(location.search).get('tab') === 'solution') { setSolutionOpened(true); setProblemTab('solution'); setCollapsed(false); setMobileView('description'); } };
    window.addEventListener('global-search-open-code', code); window.addEventListener('global-search-open-block', block);
    return () => { window.removeEventListener('global-search-open-code', code); window.removeEventListener('global-search-open-block', block); };
  }, []);
  const [showLog, setShowLog] = useState(false);
  const [clearSignal, setClearSignal] = useState(0);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const fetchedOnce = useRef(false);
  const latestSceneRef = useRef<unknown>(null);
  const timerRef = useRef<SolveTimerHandle | null>(null);
  const recorderRef = useRef<VideoRecorderHandle | null>(null);
  const codeRef = useRef<PythonCodePaneHandle | null>(null);
  const boardRef = useRef<DesignBoardHandle | null>(null);

  const { setGuard } = dock;
  useEffect(() => { setGuard(async () => await codeRef.current?.flush() !== false && await boardRef.current?.flush() !== false && await solutionRef.current?.flush() !== false && await notesRef.current?.flush() !== false); return () => setGuard(null); }, [setGuard]);

  const load = useCallback(
    async (force: boolean) => {
      setDesc({ status: 'loading', html: '', python3: null, error: '' });
      const res = await ensureProblemDescription({ problemId, force });
      if (res.ok) {
        setDesc({ status: 'ready', html: res.html, python3: res.python3, error: '' });
      } else {
        setDesc({ status: 'error', html: '', python3: null, error: res.error });
      }
    },
    [problemId],
  );

  useEffect(() => {
    if ((!initialDescription || initialDescription.python3 === null) && !fetchedOnce.current) {
      fetchedOnce.current = true;
      void load(false);
    }
  }, [initialDescription, load]);

  const onDividerPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onDividerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !splitRef.current) return;
    const rect = splitRef.current.getBoundingClientRect();
    const next = Math.min(MAX_RATIO, Math.max(MIN_RATIO, (event.clientX - rect.left) / rect.width));
    setDraggedRatio(next);
  };

  const onDividerPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    setDragging(false);
    event.currentTarget.releasePointerCapture(event.pointerId);
    window.localStorage.setItem(SPLIT_STORAGE_KEY, String(ratio));
  };

  const onCodeDividerPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingCode(true);
  };

  const onCodeDividerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingCode || !rightPaneRef.current) return;
    const rect = rightPaneRef.current.getBoundingClientRect();
    const next = Math.min(
      MAX_CODE_RATIO,
      Math.max(MIN_CODE_RATIO, (rect.right - event.clientX) / rect.width),
    );
    setDraggedCodeRatio(next);
  };

  const onCodeDividerPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    setDraggingCode(false);
    event.currentTarget.releasePointerCapture(event.pointerId);
    window.localStorage.setItem(CODE_SPLIT_STORAGE_KEY, String(codeRatio));
  };

  const toggleCode = () => {
    const next = !codeOpen;
    setCodeOpenOverride(next);
    window.localStorage.setItem(CODE_OPEN_STORAGE_KEY, next ? '1' : '0');
  };

  const loadAttemptScene = async (attempt: AttemptSnapshotSummary) => {
    const when = formatDisplay(attempt.studyDate);
    if (
      !window.confirm(
        `Replace the current board with the sketch from ${when}? Your current sketch will be overwritten.`,
      )
    ) {
      return { ok: false };
    }
    const result = await fetchAttemptScene(attempt.id);
    if (!result.ok) return result;
    const board = boardRef.current;
    if (!board) return { ok: false, error: 'The board is not ready yet.' };
    return board.loadScene(result.scene);
  };

  return (
    <div className="flex h-[calc(100dvh-11.5rem)] min-h-[480px] flex-col gap-3 md:h-[calc(100dvh-7.5rem)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href={`/problems/${slug}`}
          className="rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
        >
          ← Problem
        </Link>
        <h1 className="text-lg font-semibold tracking-tight text-white">{title}</h1>
        <DifficultyBadge difficulty={difficulty} />
        {relatedGuides.length ? <button type="button" onClick={() => openCheatsheet(relatedGuides[0])} title={`Read ${topicName} cheatsheets`} className="cursor-pointer text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-accent">{topicName} ▤</button> : <span className="text-xs text-muted">{topicName}</span>}
        <div aria-label="Problem pattern tags" className="flex flex-wrap gap-1">{patternTags.map((tag) => {
          const target = cheatsheetsForTag(tag)[0];
          return target ? <button key={tag} type="button" title={`Read cheatsheet for ${tag}`} onClick={() => openCheatsheet(target)} className="rounded-full border border-panel-border px-2 py-0.5 text-[10px] text-muted hover:border-accent hover:text-accent">{tag}</button> : <span key={tag} className="rounded-full border border-panel-border px-2 py-0.5 text-[10px] text-muted">{tag}</span>;
        })}</div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => { void dock.setEnabled(!dock.enabled); }} aria-pressed={dock.enabled} className="rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-muted hover:text-accent">{dock.enabled ? 'Fixed layout' : 'Arrange panes'}</button>
          {attempts.find((attempt) => attempt.hasCode) && <AttemptInsights attemptId={attempts.find((attempt) => attempt.hasCode)!.id} label="Review last attempt" />}
          <SolveTimer
            key={`timer-${problemId}`}
            ref={timerRef}
            problemId={problemId}
            leetcodeUrl={leetcodeUrl}
          />
          <VideoRecorder
            key={`recorder-${problemId}`}
            ref={recorderRef}
            problemId={problemId}
            onRecordingStart={() => timerRef.current?.startIfIdle()}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLog((v) => !v)}
              aria-expanded={showLog}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                showLog ? 'bg-accent text-white' : 'bg-accent/90 text-white hover:bg-accent',
              )}
            >
              {showLog ? 'Hide log' : 'Log attempt'}
            </button>
            <a
              href={leetcodeUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
            >
              LeetCode ↗
            </a>
          </div>
        </div>
      </div>

      {showLog && (
        <div className="rounded-xl border border-panel-border bg-panel p-4">
          <RatePanel
            problemId={problemId}
            getScene={() => latestSceneRef.current ?? undefined}
            getCode={() => codeRef.current?.getCode()}
            getDurationSeconds={() => timerRef.current?.getElapsedSeconds()}
            getRecordingId={() => recorderRef.current?.getRecordingId() ?? Promise.resolve({ id: null })}
            onLogged={() => {
              timerRef.current?.stop();
              recorderRef.current?.clearAfterLog();
            }}
          />
        </div>
      )}

      <div style={dock.enabled ? { display: 'none' } : undefined} className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-0">
        <div className="flex items-center gap-1 lg:hidden" role="tablist" aria-label="Workspace panes">
          {(['description', 'board', 'code'] as const).map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={mobileView === view}
              onClick={() => setMobileView(view)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors',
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
            aria-label="Problem information"
            style={{ width: collapsed ? undefined : `${ratio * 100}%` }}
            className={cn(
              'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel max-lg:w-full!',
              collapsed && 'lg:hidden',
              mobileView !== 'description' && 'max-lg:hidden',
              !collapsed && 'lg:mr-3',
            )}
          >
            <PracticePaneSurface id="problem"><div className="flex h-full min-h-0 min-w-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-panel-border px-3 py-2">
              <div role="tablist" aria-label="Problem information tabs" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                {PROBLEM_TABS.map((tab) => (
                  <button
                    key={tab}
                    id={`problem-${tab}-tab`}
                    type="button"
                    role="tab"
                    aria-selected={selectedProblemTab === tab}
                    aria-controls={`problem-${tab}-panel`}
                    tabIndex={selectedProblemTab === tab ? 0 : -1}
                    onClick={() => { if (dock.enabled && tab === 'solution') { dock.open('solution'); return; } if (tab === 'solution') setSolutionOpened(true); if (tab === 'techniques') setTechniquesOpened(true); if (tab === 'cheatsheets') setCheatsheetsOpened(true); setProblemTab(tab); }}
                    onKeyDown={(event) => {
                      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                      event.preventDefault();
                      const index = PROBLEM_TABS.indexOf(tab);
                      const next = event.key === 'Home' ? PROBLEM_TABS[0]
                        : event.key === 'End' ? PROBLEM_TABS[PROBLEM_TABS.length - 1]
                        : PROBLEM_TABS[(index + (event.key === 'ArrowRight' ? 1 : -1) + PROBLEM_TABS.length) % PROBLEM_TABS.length];
                      if (next === 'solution') { if (dock.enabled) { dock.open('solution'); return; } setSolutionOpened(true); }
                      if (next === 'techniques') setTechniquesOpened(true);
                      if (next === 'cheatsheets') setCheatsheetsOpened(true);
                      setProblemTab(next);
                      document.getElementById(`problem-${next}-tab`)?.focus();
                    }}
                    className={cn('cursor-pointer border-b-2 py-0.5 text-xs font-semibold capitalize transition-colors', selectedProblemTab === tab ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-slate-200')}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <span className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span role="group" aria-label="Left pane text size" className="flex items-center overflow-hidden rounded border border-panel-border">
                  <button type="button" aria-label="Decrease left pane text size" title="Decrease left pane text size" disabled={leftTextSize <= MIN_LEFT_TEXT_SIZE} onClick={() => changeLeftTextSize(leftTextSize - 10)} className="cursor-pointer px-1.5 py-0.5 text-[10.5px] leading-none text-slate-300 hover:bg-white/5 disabled:cursor-default disabled:opacity-35">A−</button>
                  <button type="button" aria-label="Reset left pane text size to 100%" title="Reset left pane text size to 100%" onClick={() => changeLeftTextSize(100)} className="min-w-9 cursor-pointer border-x border-panel-border px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-muted hover:bg-white/5 hover:text-slate-200">{leftTextSize}%</button>
                  <button type="button" aria-label="Increase left pane text size" title="Increase left pane text size" disabled={leftTextSize >= MAX_LEFT_TEXT_SIZE} onClick={() => changeLeftTextSize(leftTextSize + 10)} className="cursor-pointer px-1.5 py-0.5 text-[10.5px] leading-none text-slate-300 hover:bg-white/5 disabled:cursor-default disabled:opacity-35">A+</button>
                </span>
                {selectedProblemTab === 'description' && desc.status === 'ready' && (
                  <button
                    type="button"
                    onClick={() => void load(true)}
                    className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 transition-colors hover:border-slate-500 hover:text-slate-200"
                  >
                    Refresh
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { if (dock.enabled) void dock.close('problem'); else setCollapsed(true); }}
                  aria-label="Collapse problem pane"
                  className="hidden cursor-pointer rounded border border-panel-border px-1.5 py-0.5 transition-colors hover:border-slate-500 hover:text-slate-200 lg:inline-block"
                >
                  Collapse ‹
                </button>
              </span>
            </div>
            <div
              style={leftTextStyle}
              id="problem-description-panel"
              role="tabpanel"
              aria-labelledby="problem-description-tab"
              hidden={selectedProblemTab !== 'description'}
              tabIndex={0}
              className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
            >
              {desc.status === 'loading' && (
                <p className="text-sm text-muted">Loading description from LeetCode…</p>
              )}
              {desc.status === 'error' && (
                <div className="space-y-3">
                  <p className="text-sm text-rose-300">{desc.error}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void load(true)}
                      className="cursor-pointer rounded-lg bg-accent/90 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent"
                    >
                      Retry
                    </button>
                    <a
                      href={leetcodeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-200 transition-colors hover:border-slate-500"
                    >
                      Open on LeetCode ↗
                    </a>
                  </div>
                </div>
              )}
              {desc.status === 'ready' && (
                <>
                  <div
                    className="problem-description"
                    dangerouslySetInnerHTML={{ __html: desc.html }}
                  />
                  {desc.python3 && <StarterCode code={desc.python3} />}
                </>
              )}
            </div>
            <div hidden={problemTab !== 'solution' || dock.enabled} className="min-h-0 flex-1">
              <PracticePaneSurface id="solution"><div style={leftTextStyle} id="problem-solution-panel" role="tabpanel" aria-labelledby="problem-solution-tab" tabIndex={0} className="h-full min-h-0 overflow-y-auto px-5 py-4">
                {(solutionOpened || dock.opened.has('solution')) && <ProblemSolution saveRef={solutionRef} key={problemId} problemId={problemId} initialBlocks={initialSolution} initialCards={solutionCards} />}
              </div></PracticePaneSurface>
            </div>
            <div
              style={leftTextStyle}
              id="problem-framework-panel"
              role="tabpanel"
              aria-labelledby="problem-framework-tab"
              hidden={problemTab !== 'framework'}
              tabIndex={0}
              className="min-h-0 flex-1 overflow-hidden"
            >
              <InterviewFramework />
            </div>
            <div style={leftTextStyle} id="problem-techniques-panel" role="tabpanel" aria-labelledby="problem-techniques-tab" hidden={problemTab !== 'techniques'} tabIndex={0} className="min-h-0 flex-1 overflow-hidden">
              {techniquesOpened && <InterviewTechniques />}
            </div>
            <div style={leftTextStyle} id="problem-cheatsheets-panel" role="tabpanel" aria-labelledby="problem-cheatsheets-tab" hidden={problemTab !== 'cheatsheets'} tabIndex={0} className="min-h-0 flex-1 overflow-hidden">
              {cheatsheetsOpened && <InterviewCheatsheets related={relatedGuides} selection={cheatsheetSelection} onSelect={selectCheatsheet} />}
            </div>
            </div></PracticePaneSurface>
          </section>

          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={onDividerPointerDown}
            onPointerMove={onDividerPointerMove}
            onPointerUp={onDividerPointerUp}
            className={cn(
              'hidden w-1.5 shrink-0 cursor-col-resize rounded-full transition-colors lg:block',
              dragging ? 'bg-accent/70' : 'bg-panel-border hover:bg-accent/40',
              collapsed && 'lg:hidden',
            )}
          />

          <div
            ref={rightPaneRef}
            className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row"
          >
            <section
              aria-label="Scratch board"
              className={cn(
                'flex min-h-0 min-w-0 flex-1 flex-col',
                mobileView !== 'board' && 'max-lg:hidden',
              )}
            >
              <PracticePaneSurface id="board"><div className="flex h-full min-h-0 flex-col">
              <div className="mb-2 flex items-center gap-2">
                {collapsed && (
                  <button
                    type="button"
                    onClick={() => setCollapsed(false)}
                    className="hidden cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200 lg:block"
                  >
                    Show problem ›
                  </button>
                )}
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { if (dock.enabled) dock.open('code'); else toggleCode(); }}
                    aria-expanded={codeOpen}
                    className="hidden cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200 lg:block"
                  >
                    {dock.enabled ? 'Show code' : codeOpen ? 'Hide code' : 'Show code'}
                  </button>
                  <AttemptHistoryMenu
                    attempts={attempts}
                    kind="scene"
                    label="History"
                    onLoad={loadAttemptScene}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Clear the board? The current sketch will be erased.')) {
                        setClearSignal((n) => n + 1);
                      }
                    }}
                    className="cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-rose-500/60 hover:text-rose-300"
                  >
                    Clear board
                  </button>
                </div>
              </div>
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
              </div></PracticePaneSurface>
            </section>

            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={onCodeDividerPointerDown}
              onPointerMove={onCodeDividerPointerMove}
              onPointerUp={onCodeDividerPointerUp}
              className={cn(
                'hidden w-1.5 shrink-0 cursor-col-resize rounded-full transition-colors lg:mx-1.5 lg:block',
                draggingCode ? 'bg-accent/70' : 'bg-panel-border hover:bg-accent/40',
                !codeOpen && 'lg:hidden',
              )}
            />

            <div
              style={codeOpen ? { width: `${codeRatio * 100}%` } : undefined}
              className={cn(
                'flex min-h-0 min-w-0 flex-col max-lg:w-full! max-lg:flex-1 lg:shrink-0',
                !codeOpen && 'lg:hidden',
                mobileView !== 'code' && 'max-lg:hidden',
              )}
            >
              <PracticePaneSurface id="code"><PythonCodePane
                key={problemId}
                ref={codeRef}
                problemId={problemId}
                initialCode={initialCode}
                starterCode={desc.python3}
                attempts={attempts}
              /></PracticePaneSurface>
            </div>
          </div>
        </div>
      </div>
      <div hidden><PracticePaneSurface id="notes"><div className="h-full overflow-y-auto p-4">{dock.opened.has('notes') && <><h2 className="mb-4 text-sm font-semibold">Problem notes</h2><NotesForm saveRef={notesRef} problemId={problemId} initial={initialNotes ?? { keyInsight: '', commonMistake: '', notes: '' }} /></>}</div></PracticePaneSurface></div>
      {dock.enabled && <PracticeDockWorkspace />}
      {dock.error && !dock.enabled && <p role="status" className="text-xs text-rose-300">{dock.error}</p>}
    </div>
  );
}

function StarterCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-5 border-t border-panel-border pt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Python 3</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(code).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              },
              () => {},
            );
          }}
          className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-panel-border bg-[#0b0d12] p-3 font-mono text-[12.5px] leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}
