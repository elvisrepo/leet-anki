'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type * as Monaco from 'monaco-editor';
import type { PythonLanguageStatus } from '@/lib/python-language-client';
import { PYTHON_DOCUMENT_URI } from '@/lib/python-language-source';
import { loadMonaco } from '@/lib/load-monaco';
import { fetchAttemptCode, saveProblemCodeDraft } from '@/app/actions';
import { AttemptHistoryMenu } from '@/components/attempt-history-menu';
import { DebugVisualizeHelp } from '@/components/debug-visualize-help';
import { PythonTutorDialog } from '@/components/python-tutor-dialog';
import type { AttemptSnapshotSummary } from '@/lib/attempts';
import { cn } from '@/lib/cn';
import {
  abortPythonDebug,
  runPythonDebug,
  startPythonDebug,
  stepPythonDebug,
  type DebugFrame,
  type DebugResponse,
  type DebugStepAction,
} from '@/lib/python-debug';

function LocalsTable({ frame }: { frame: DebugFrame }) {
  return (
    <table className="w-full text-left font-mono text-[11.5px]">
      <tbody>
        {frame.locals.map((local) => (
          <tr key={local.name} className="align-top">
            <td className="w-[38%] pr-3 text-sky-300">{local.name}</td>
            <td className="break-all whitespace-pre-wrap text-slate-200">
              {local.value}
              <span className="ml-2 text-[10px] text-muted">{local.type}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Status = 'idle' | 'running' | 'paused' | 'finished';
type ResultState = 'ok' | 'error' | null;
type PanelTab = 'output' | 'debug';

const DEBUG_PANEL_HEIGHT_KEY = 'python-debug-panel-height';
const DEFAULT_DEBUG_PANEL_HEIGHT = 220;
const MIN_DEBUG_PANEL_HEIGHT = 120;

const AUTO_SUGGESTIONS_KEY = 'python-editor-auto-suggestions';
const EDITOR_FONT_SIZE_KEY = 'python-editor-font-size';
const DEFAULT_EDITOR_FONT_SIZE = 12.5;
const MIN_EDITOR_FONT_SIZE = 10;
const MAX_EDITOR_FONT_SIZE = 22.5;
const EDITOR_FONT_STEP = 1.25;

function clampDebugPanelHeight(height: number, maxHeight: number): number {
  return Math.min(maxHeight, Math.max(MIN_DEBUG_PANEL_HEIGHT, height));
}

function clampEditorFontSize(size: number): number {
  return Math.min(MAX_EDITOR_FONT_SIZE, Math.max(MIN_EDITOR_FONT_SIZE, size));
}

export interface PythonCodePaneHandle {
  getCode(): string;
  flush(): Promise<boolean>;
}

export const PythonCodePane = forwardRef<
  PythonCodePaneHandle,
  {
    problemId: number;
    initialCode: string | null;
    starterCode: string | null;
    attempts: AttemptSnapshotSummary[];
  }
>(function PythonCodePane({ problemId, initialCode, starterCode, attempts }, ref) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const breakpointDecorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  const debugDecorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null);
  const [editorReady, setEditorReady] = useState(0);
  const [autoSuggestions, setAutoSuggestions] = useState(true);
  const [languageStatus, setLanguageStatus] = useState<PythonLanguageStatus>('loading');
  const [languageRetry, setLanguageRetry] = useState(0);
  const onToggleRef = useRef<(line: number) => void>(() => {});
  const seedRef = useRef(initialCode ?? starterCode ?? '');
  const [measured, setMeasured] = useState(false);
  const dirtyRef = useRef(false);
  const programmaticRef = useRef(false);
  const lockedRef = useRef(false);
  const breakpointsRef = useRef<number[]>([]);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [resultState, setResultState] = useState<ResultState>(null);
  const [output, setOutput] = useState('');
  const [frames, setFrames] = useState<DebugFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [tab, setTab] = useState<PanelTab>('output');
  const [panelHeight, setPanelHeight] = useState(DEFAULT_DEBUG_PANEL_HEIGHT);
  const [panelMaxHeight, setPanelMaxHeight] = useState(DEFAULT_DEBUG_PANEL_HEIGHT);
  const panelHeightLoadedRef = useRef(false);
  const [editorFontSize, setEditorFontSize] = useState(DEFAULT_EDITOR_FONT_SIZE);
  const editorFontSizeLoadedRef = useRef(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [tutorCode, setTutorCode] = useState<string | null>(null);

  const saveQueue = useRef<Promise<{ ok: boolean }>>(Promise.resolve({ ok: true }));
  const lastSaved = useRef(initialCode ?? starterCode ?? '');
  const persistCode = useCallback((code: string) => {
    const next = saveQueue.current.catch(() => ({ ok: false })).then(async () => {
      if (lastSaved.current === code) return { ok: true };
      const result = await saveProblemCodeDraft({ problemId, code });
      if (result.ok) { lastSaved.current = code; if (viewRef.current?.getValue() === code) dirtyRef.current = false; }
      return result;
    }).catch(() => ({ ok: false }));
    saveQueue.current = next;
    return next;
  }, [problemId]);
  const flush = useCallback(async () => {
    if (saveTimerRef.current) { clearTimeout(saveTimerRef.current); saveTimerRef.current = null; }
    try { const result = await persistCode(viewRef.current?.getValue() ?? seedRef.current); setSaveState(result.ok ? 'saved' : 'error'); return result.ok; }
    catch { setSaveState('error'); return false; }
  }, [persistCode]);
  useImperativeHandle(
    ref,
    () => ({
      getCode: () => viewRef.current?.getValue() ?? seedRef.current,
      flush,
    }),
    [flush],
  );

  const applyBreakpoints = useCallback((next: number[]) => {
    breakpointsRef.current = next;
    setBreakpoints(next);
    const monaco = monacoRef.current;
    const model = viewRef.current?.getModel();
    if (monaco && model) breakpointDecorationsRef.current?.set(next
      .filter((line) => line >= 1 && line <= model.getLineCount())
      .map((line) => ({
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, glyphMarginClassName: 'leet-breakpoint', glyphMarginHoverMessage: { value: 'Breakpoint' } },
      })));
  }, []);

  const toggleBreakpoint = useCallback(
    (line: number) => {
      if (lockedRef.current) return;
      const prev = breakpointsRef.current;
      applyBreakpoints(
        prev.includes(line)
          ? prev.filter((value) => value !== line)
          : [...prev, line].sort((a, b) => a - b),
      );
    },
    [applyBreakpoints],
  );

  useEffect(() => {
    onToggleRef.current = toggleBreakpoint;
  }, [toggleBreakpoint]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const update = () => {
      if (host.clientWidth > 0 && host.clientHeight > 0) setMeasured(true);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!measured || !hostRef.current) return;
    const host = hostRef.current;
    let cancelled = false;
    let disposeEditor: (() => void) | undefined;
    void loadMonaco().then(({ monaco }) => {
      if (cancelled) return;
      monacoRef.current = monaco;
      const model = monaco.editor.createModel(seedRef.current, 'python', monaco.Uri.parse(PYTHON_DOCUMENT_URI));
      model.updateOptions({ tabSize: 4, insertSpaces: true, trimAutoWhitespace: true });
      const view = monaco.editor.create(host, {
        model, theme: 'leet-anki', automaticLayout: true,
        fontSize: DEFAULT_EDITOR_FONT_SIZE, lineHeight: 21,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        minimap: { enabled: false }, glyphMargin: true, folding: true,
        lineNumbersMinChars: 3, scrollBeyondLastLine: false,
        padding: { top: 8, bottom: 8 }, tabSize: 4, insertSpaces: true,
        detectIndentation: false, autoIndent: 'full',
        autoClosingBrackets: 'always', autoClosingQuotes: 'always',
        guides: { indentation: true, highlightActiveIndentation: true, bracketPairs: true },
        bracketPairColorization: { enabled: true },
        contextmenu: true, suggestOnTriggerCharacters: true,
        wordBasedSuggestions: 'off', suggestSelection: 'first',
        suggest: { showWords: false, preview: true, localityBonus: true },
        readOnly: lockedRef.current,
      });
      viewRef.current = view;
      breakpointDecorationsRef.current = view.createDecorationsCollection();
      debugDecorationsRef.current = view.createDecorationsCollection();
      const contentListener = model.onDidChangeContent(() => {
        const moved = [...new Set(breakpointDecorationsRef.current?.getRanges().map((range) => range.startLineNumber) ?? [])];
        if (moved.join(',') !== breakpointsRef.current.join(',')) {
          breakpointsRef.current = moved;
          setBreakpoints(moved);
        }
        if (programmaticRef.current) return;
        dirtyRef.current = true;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        setSaveState('saving');
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null;
          void persistCode(model.getValue()).then((result) => {
            if (!cancelled) setSaveState(result.ok ? 'saved' : 'error');
          });
        }, 700);
      });
      const mouseListener = view.onMouseDown((event) => {
        if (event.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && event.target.position) {
          onToggleRef.current(event.target.position.lineNumber);
        }
      });
      disposeEditor = () => {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
          if (dirtyRef.current) void persistCode(model.getValue());
        }
        contentListener.dispose();
        mouseListener.dispose();
        view.dispose();
        model.dispose();
        viewRef.current = null;
        breakpointDecorationsRef.current = null;
        debugDecorationsRef.current = null;
      };
      setEditorReady((value) => value + 1);
    }).catch(() => {
      if (!cancelled) setLanguageStatus('error');
    });
    return () => { cancelled = true; disposeEditor?.(); };
  }, [measured, problemId, persistCode]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setAutoSuggestions(window.localStorage.getItem(AUTO_SUGGESTIONS_KEY) !== 'off'); }
      catch { /* Storage can be unavailable in private browsing. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.updateOptions({
      quickSuggestions: autoSuggestions ? { other: 'on', comments: 'off', strings: 'off' } : false,
      suggestOnTriggerCharacters: autoSuggestions,
      parameterHints: { enabled: autoSuggestions },
    });
    if (!autoSuggestions) view.trigger('settings', 'hideSuggestWidget', {});
  }, [autoSuggestions, editorReady]);

  useEffect(() => {
    const view = viewRef.current;
    const monaco = monacoRef.current;
    if (!editorReady || !view || !monaco) return;
    let active = true;
    let service: { dispose(): void } | undefined;
    void import('@/lib/python-language-client').then(({ createPythonLanguageService }) => {
      if (!active) return;
      service = createPythonLanguageService(monaco, view, (next) => {
        if (active) setLanguageStatus(next);
      });
    }).catch(() => { if (active) setLanguageStatus('error'); });
    return () => { active = false; service?.dispose(); };
  }, [editorReady, languageRetry]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => viewRef.current?.layout());
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!starterCode || initialCode !== null || dirtyRef.current) return;
    const view = viewRef.current;
    if (!view) {
      if (seedRef.current === '') seedRef.current = starterCode;
      return;
    }
    if (view.getValue().length !== 0) return;
    programmaticRef.current = true;
    view.setValue(starterCode);
    programmaticRef.current = false;
  }, [editorReady, initialCode, starterCode]);

  useEffect(() => {
    const locked = status === 'running' || status === 'paused';
    lockedRef.current = locked;
    viewRef.current?.updateOptions({ readOnly: locked });
  }, [editorReady, status]);

  useEffect(() => {
    return () => {
      abortPythonDebug();
    };
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const update = () => {
      setPanelMaxHeight(Math.max(MIN_DEBUG_PANEL_HEIGHT, section.clientHeight - 140));
    };
    const animation = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(section);
    return () => {
      cancelAnimationFrame(animation);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!measured) return;
    const animation = requestAnimationFrame(() => {
      const raw = window.localStorage.getItem(DEBUG_PANEL_HEIGHT_KEY);
      const stored = raw === null ? null : Number(raw);
      const paneHeight = sectionRef.current?.clientHeight ?? window.innerHeight;
      const maxHeight = Math.max(MIN_DEBUG_PANEL_HEIGHT, paneHeight - 140);
      const next =
        stored !== null && Number.isFinite(stored)
          ? clampDebugPanelHeight(stored, maxHeight)
          : Math.min(DEFAULT_DEBUG_PANEL_HEIGHT, maxHeight);
      panelHeightLoadedRef.current = true;
      setPanelHeight(next);
      window.localStorage.setItem(DEBUG_PANEL_HEIGHT_KEY, String(next));
    });
    return () => cancelAnimationFrame(animation);
  }, [measured]);

  useEffect(() => {
    if (!panelHeightLoadedRef.current) return;
    const timer = setTimeout(() => {
      window.localStorage.setItem(DEBUG_PANEL_HEIGHT_KEY, String(panelHeight));
    }, 120);
    return () => clearTimeout(timer);
  }, [panelHeight]);

  useEffect(() => {
    const animation = requestAnimationFrame(() => {
      const raw = window.localStorage.getItem(EDITOR_FONT_SIZE_KEY);
      const stored = raw === null ? null : Number(raw);
      const next =
        stored !== null && Number.isFinite(stored)
          ? clampEditorFontSize(stored)
          : DEFAULT_EDITOR_FONT_SIZE;
      editorFontSizeLoadedRef.current = true;
      setEditorFontSize(next);
      window.localStorage.setItem(EDITOR_FONT_SIZE_KEY, String(next));
    });
    return () => cancelAnimationFrame(animation);
  }, []);

  useEffect(() => {
    if (!editorFontSizeLoadedRef.current) return;
    const timer = setTimeout(() => {
      window.localStorage.setItem(EDITOR_FONT_SIZE_KEY, String(editorFontSize));
    }, 120);
    return () => clearTimeout(timer);
  }, [editorFontSize]);

  useEffect(() => {
    viewRef.current?.updateOptions({ fontSize: editorFontSize });
  }, [editorFontSize, editorReady]);

  const setLineHighlight = (line: number | null, error = false, scroll = false) => {
    const view = viewRef.current;
    const monaco = monacoRef.current;
    const model = view?.getModel();
    if (!view || !monaco || !model) return;
    if (!line) { debugDecorationsRef.current?.clear(); return; }
    const lineNumber = Math.min(Math.max(1, line), model.getLineCount());
    debugDecorationsRef.current?.set([{
      range: new monaco.Range(lineNumber, 1, lineNumber, 1),
      options: { isWholeLine: true, className: error ? 'leet-error-line' : 'leet-debug-line' },
    }]);
    if (scroll) view.revealLineInCenter(lineNumber);
  };

  const finish = (response: Extract<DebugResponse, { kind: 'finished' }>) => {
    const extra = response.ok ? '' : response.traceback || response.error || 'Error';
    setOutput((prev) => {
      const base = prev + (response.output ?? '');
      if (!extra) return base;
      return `${base}${base && !base.endsWith('\n') ? '\n' : ''}${extra}`;
    });
    setStatus('finished');
    setResultState(response.ok ? 'ok' : 'error');
    setTab('output');
    setFrames([]);
    setFrameIndex(0);
    setLineHighlight(response.ok ? null : (response.line ?? null), true);
  };

  const applyResponse = (response: DebugResponse) => {
    if (response.kind === 'paused') {
      setOutput((prev) => prev + response.output);
      setFrames(response.frames);
      setFrameIndex(0);
      setStatus('paused');
      setResultState(null);
      setLineHighlight(response.line);
      setTab('debug');
      return;
    }
    if (response.kind === 'finished') {
      finish(response);
      return;
    }
    setStatus('idle');
    setResultState(null);
    setFrames([]);
    setFrameIndex(0);
    setLineHighlight(null);
  };

  const code = () => viewRef.current?.getValue() ?? '';

  const handleRun = async () => {
    if (status === 'running' || !code().trim()) return;
    setOutput('');
    setFrames([]);
    setResultState(null);
    setStatus('running');
    setTab('output');
    setLineHighlight(null);
    applyResponse(await runPythonDebug(code()));
  };

  const handleDebug = async () => {
    if (status === 'running' || !code().trim()) return;
    setOutput('');
    setFrames([]);
    setResultState(null);
    setStatus('running');
    setTab('output');
    setLineHighlight(null);
    applyResponse(await startPythonDebug(code(), breakpointsRef.current));
  };

  const handleStep = async (action: DebugStepAction) => {
    if (status !== 'paused') return;
    setStatus('running');
    applyResponse(await stepPythonDebug(action));
  };

  const handleStop = () => {
    if (status === 'running') {
      abortPythonDebug();
      setStatus('idle');
      setFrames([]);
      setLineHighlight(null);
      return;
    }
    if (status === 'paused') {
      void stepPythonDebug('stop').then(applyResponse);
    }
  };

  const cancelPendingSave = () => {
    if (!saveTimerRef.current) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
  };

  const clearRunState = () => {
    setStatus('idle');
    setResultState(null);
    setOutput('');
    setFrames([]);
    setFrameIndex(0);
    setLineHighlight(null);
    setTab('output');
  };

  const handleReset = () => {
    if (status === 'running' || status === 'paused') return;
    if (!window.confirm('Reset the editor to the starter code? Your current code will be replaced.')) return;
    const view = viewRef.current;
    if (!view) return;
    cancelPendingSave();
    const text = starterCode ?? '';
    programmaticRef.current = true;
    view.pushUndoStop();
    view.executeEdits('reset', [{ range: view.getModel()!.getFullModelRange(), text }]);
    view.pushUndoStop();
    view.setPosition({ lineNumber: 1, column: 1 });
    view.revealLine(1);
    programmaticRef.current = false;
    dirtyRef.current = true;
    setSaveState('saving');
    clearRunState();
    void persistCode(text).then((result) => {
      setSaveState(result.ok ? 'saved' : 'error');
    });
  };

  const loadAttemptCode = async (attempt: AttemptSnapshotSummary) => {
    if (status === 'running' || status === 'paused') {
      return { ok: false, error: 'Stop the debugger before loading code.' };
    }
    const result = await fetchAttemptCode(attempt.id);
    if (!result.ok) return result;
    const view = viewRef.current;
    if (!view) return { ok: false, error: 'The editor is not ready yet.' };
    cancelPendingSave();
    programmaticRef.current = true;
    view.pushUndoStop();
    view.executeEdits('load-attempt', [{ range: view.getModel()!.getFullModelRange(), text: result.code }]);
    view.pushUndoStop();
    view.setPosition({ lineNumber: 1, column: 1 });
    view.revealLine(1);
    programmaticRef.current = false;
    dirtyRef.current = true;
    setSaveState('saving');
    clearRunState();
    const saved = await persistCode(result.code);
    setSaveState(saved.ok ? 'saved' : 'error');
    return { ok: true };
  };

  const paused = status === 'paused';
  const selectedFrame = frames[frameIndex] ?? frames[0];
  const selectFrame = (index: number) => {
    setFrameIndex(index);
    const frame = frames[index];
    if (frame) setLineHighlight(frame.line, false, true);
  };

  const beginPanelResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = panelHeight;
    const maxHeight = Math.max(
      MIN_DEBUG_PANEL_HEIGHT,
      (sectionRef.current?.clientHeight ?? window.innerHeight) - 140,
    );
    const onMove = (moveEvent: PointerEvent) => {
      setPanelHeight(clampDebugPanelHeight(startHeight + startY - moveEvent.clientY, maxHeight));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const resizePanelWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const maxHeight = Math.max(
      MIN_DEBUG_PANEL_HEIGHT,
      (sectionRef.current?.clientHeight ?? window.innerHeight) - 140,
    );
    setPanelHeight((current) =>
      clampDebugPanelHeight(current + (event.key === 'ArrowUp' ? 16 : -16), maxHeight),
    );
  };

  const resetPanelHeight = () => {
    const maxHeight = Math.max(
      MIN_DEBUG_PANEL_HEIGHT,
      (sectionRef.current?.clientHeight ?? window.innerHeight) - 140,
    );
    setPanelHeight(Math.min(DEFAULT_DEBUG_PANEL_HEIGHT, maxHeight));
  };

  const adjustEditorFontSize = (step: number) => {
    setEditorFontSize((current) => clampEditorFontSize(current + step));
  };

  const editorFontPercent = Math.round((editorFontSize / DEFAULT_EDITOR_FONT_SIZE) * 100);
  const editorStyle = {
    '--editor-font-size': `${editorFontSize}px`,
  } as CSSProperties;
  const statusText =
    status === 'running'
      ? 'Running…'
      : paused
        ? `Paused · line ${selectedFrame?.line ?? '—'}`
        : resultState === 'ok'
          ? 'Finished'
          : resultState === 'error'
            ? 'Stopped on error'
            : breakpoints.length > 0
              ? `${breakpoints.length} breakpoint${breakpoints.length === 1 ? '' : 's'}`
              : 'Click the gutter for breakpoints';

  return (
    <section
      ref={sectionRef}
      aria-label="Python editor"
      style={editorStyle}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel"
    >
      <div className="flex items-center justify-between gap-2 border-b border-panel-border px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold tracking-wide text-muted uppercase">Python 3</span>
          <button
            type="button"
            role="switch"
            aria-label="Automatic code suggestions"
            aria-checked={autoSuggestions}
            data-testid="python-auto-suggestions"
            title="Show suggestions while typing. When off, press Ctrl+Space for manual suggestions."
            onClick={() => {
              const next = !autoSuggestions;
              setAutoSuggestions(next);
              try { window.localStorage.setItem(AUTO_SUGGESTIONS_KEY, next ? 'on' : 'off'); }
              catch { /* Keep the setting for this editor even when storage is unavailable. */ }
            }}
            className={cn('rounded border px-1.5 py-0.5 text-[10px] transition-colors', autoSuggestions ? 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10' : 'border-panel-border text-muted hover:bg-white/5')}
          >
            Auto: {autoSuggestions ? 'On' : 'Off'}
          </button>
          <span data-testid="python-language-status" aria-live="polite" className="text-[10px] text-muted"
            title="Python completions, hover information and live error highlighting run locally in your browser. Ctrl+Space opens suggestions; Tab or Enter accepts one.">
            {languageStatus === 'loading' ? 'Loading suggestions…' : languageStatus === 'ready' ? 'Suggestions & checks ready' : 'Python checks unavailable'}
          </span>
          {languageStatus === 'error' && (
            <button type="button" onClick={() => setLanguageRetry((n) => n + 1)} className="text-[10px] text-accent hover:underline">Retry</button>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted">
          {saveState === 'saving' && <span>Saving…</span>}
          {saveState === 'saved' && <span>Saved</span>}
          {saveState === 'error' && <span className="text-rose-300">Save failed</span>}
          <span
            role="group"
            aria-label="Editor text size"
            className="flex items-center overflow-hidden rounded border border-panel-border"
          >
            <button
              type="button"
              data-testid="editor-font-decrease"
              onClick={() => adjustEditorFontSize(-EDITOR_FONT_STEP)}
              disabled={editorFontSize <= MIN_EDITOR_FONT_SIZE}
              title="Decrease editor text size"
              className="cursor-pointer px-1.5 py-0.5 text-[10.5px] leading-none text-slate-300 transition-colors hover:bg-white/5 disabled:cursor-default disabled:opacity-35"
            >
              A−
            </button>
            <button
              type="button"
              data-testid="editor-font-reset"
              onClick={() => setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE)}
              title="Reset editor text size to 100%"
              className="min-w-9 cursor-pointer border-x border-panel-border px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-muted transition-colors hover:bg-white/5 hover:text-slate-200"
            >
              {editorFontPercent}%
            </button>
            <button
              type="button"
              data-testid="editor-font-increase"
              onClick={() => adjustEditorFontSize(EDITOR_FONT_STEP)}
              disabled={editorFontSize >= MAX_EDITOR_FONT_SIZE}
              title="Increase editor text size"
              className="cursor-pointer px-1.5 py-0.5 text-[10.5px] leading-none text-slate-300 transition-colors hover:bg-white/5 disabled:cursor-default disabled:opacity-35"
            >
              A+
            </button>
          </span>
          <AttemptHistoryMenu
            attempts={attempts}
            kind="code"
            label="Load"
            disabled={status === 'running' || status === 'paused'}
            onLoad={loadAttemptCode}
            onReset={handleReset}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-panel-border px-3 py-2">
        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={status === 'running'}
          className="cursor-pointer rounded border border-emerald-500/40 px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/10 disabled:cursor-default disabled:opacity-40"
        >
          ▶ Run
        </button>
        <button
          type="button"
          onClick={() => void handleDebug()}
          disabled={status === 'running'}
          className="cursor-pointer rounded border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-500/10 disabled:cursor-default disabled:opacity-40"
        >
          Debug
        </button>
        <button
          type="button"
          data-testid="python-tutor-button"
          onClick={() => setTutorCode(code())}
          disabled={status === 'running'}
          title="Step through this code in Python Tutor"
          className="cursor-pointer rounded border border-sky-500/40 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition-colors hover:bg-sky-500/10 disabled:cursor-default disabled:opacity-40"
        >
          Visualize
        </button>
        <DebugVisualizeHelp />

        {paused && (
          <>
            <span className="mx-1 h-4 w-px bg-panel-border" />
            <button type="button" onClick={() => void handleStep('continue')} className="cursor-pointer rounded border border-panel-border px-2 py-0.5 text-[11px] text-slate-200 transition-colors hover:border-accent/60 hover:text-accent">
              Continue
            </button>
            <button type="button" onClick={() => void handleStep('over')} className="cursor-pointer rounded border border-panel-border px-2 py-0.5 text-[11px] text-slate-200 transition-colors hover:border-accent/60 hover:text-accent">
              Step over
            </button>
            <button type="button" onClick={() => void handleStep('into')} className="cursor-pointer rounded border border-panel-border px-2 py-0.5 text-[11px] text-slate-200 transition-colors hover:border-accent/60 hover:text-accent">
              Step in
            </button>
            <button type="button" onClick={() => void handleStep('out')} className="cursor-pointer rounded border border-panel-border px-2 py-0.5 text-[11px] text-slate-200 transition-colors hover:border-accent/60 hover:text-accent">
              Step out
            </button>
          </>
        )}

        {(status === 'running' || paused) && (
          <button
            type="button"
            onClick={handleStop}
            className="cursor-pointer rounded border border-rose-500/40 px-2 py-0.5 text-[11px] text-rose-300 transition-colors hover:bg-rose-500/10"
          >
            Stop
          </button>
        )}

        <span className="ml-auto truncate text-[11px] text-muted">{statusText}</span>
      </div>

      <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden" />

      <div
        data-testid="debug-panel"
        className="flex shrink-0 flex-col overflow-hidden border-t border-panel-border"
        style={{ height: panelHeight, maxHeight: 'calc(100% - 140px)' }}
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize debug panel"
          aria-valuemin={MIN_DEBUG_PANEL_HEIGHT}
          aria-valuemax={panelMaxHeight}
          aria-valuenow={panelHeight}
          tabIndex={0}
          data-testid="debug-panel-resizer"
          onPointerDown={beginPanelResize}
          onKeyDown={resizePanelWithKeyboard}
          onDoubleClick={resetPanelHeight}
          title="Drag to resize; double-click to reset"
          className="group flex h-2.5 shrink-0 cursor-row-resize touch-none items-center justify-center bg-panel transition-colors hover:bg-white/5 focus:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-inset"
        >
          <span className="h-0.5 w-10 rounded-full bg-panel-border transition-colors group-hover:bg-accent/60 group-focus:bg-accent/60" />
        </div>

        <div className="flex shrink-0 items-center gap-1 border-b border-panel-border px-2 py-1.5">
          {(['output', 'debug'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                'cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium transition-colors',
                tab === value ? 'bg-accent/20 text-accent' : 'text-muted hover:text-slate-200',
              )}
            >
              {value === 'debug' ? 'Debug' : 'Output'}
              {value === 'debug' && frames.length > 0 ? ` (${frames.length})` : ''}
            </button>
          ))}
          {tab === 'output' && output && (
            <button
              type="button"
              onClick={() => setOutput('')}
              className="ml-auto cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:text-slate-200"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col border-t border-panel-border bg-[#0b0d12]">
          {tab === 'output' && (
            <pre className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-slate-200">
              {output || (
                <span className="text-muted">
                  Run your solution or start a debug session — output appears here.
                </span>
              )}
            </pre>
          )}

          {tab === 'debug' &&
            (!paused || !selectedFrame ? (
              <p className="m-auto max-w-64 px-4 text-center text-[11.5px] leading-relaxed text-muted">
                {status === 'running'
                  ? 'Waiting for the debugger to pause…'
                  : 'Start Debug and pause to see variables and the call stack together.'}
              </p>
            ) : (
              <>
                <section className="flex min-h-0 flex-[1.15] flex-col border-b border-panel-border">
                  <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-1">
                    <span className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                      Variables
                    </span>
                    <span className="truncate text-[10px] text-muted">
                      {selectedFrame.function} · {selectedFrame.locals.length}
                    </span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto px-3 pb-2">
                    {selectedFrame.locals.length === 0 ? (
                      <p className="text-[11px] text-muted">No local variables in this frame.</p>
                    ) : (
                      <LocalsTable frame={selectedFrame} />
                    )}
                  </div>
                </section>

                <section className="flex min-h-0 flex-1 flex-col">
                  <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-1">
                    <span className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                      Call Stack
                    </span>
                    <span className="text-[10px] text-muted">Click a frame to inspect</span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto pb-1">
                    {frames.map((frame, index) => (
                      <button
                        key={`${frame.function}-${frame.line}-${index}`}
                        type="button"
                        data-testid={`stack-frame-${index}`}
                        aria-current={index === frameIndex ? 'true' : undefined}
                        onClick={() => selectFrame(index)}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-2 px-3 py-1 text-left font-mono text-[11.5px] transition-colors',
                          index === frameIndex
                            ? 'bg-accent/15 text-accent'
                            : 'text-slate-300 hover:bg-white/5',
                        )}
                      >
                        <span className="truncate">{frame.function}</span>
                        <span className="ml-auto shrink-0 text-[10.5px] text-muted">
                          line {frame.line}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            ))}
        </div>
      </div>

      {tutorCode !== null && (
        <PythonTutorDialog code={tutorCode} onClose={() => setTutorCode(null)} />
      )}
    </section>
  );
});
