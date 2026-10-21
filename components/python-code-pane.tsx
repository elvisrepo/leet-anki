'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Compartment, EditorState, RangeSet, StateEffect, StateField, type Extension } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import {
  Decoration,
  EditorView,
  GutterMarker,
  drawSelection,
  gutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
  type DecorationSet,
} from '@codemirror/view';
import { oneDark } from '@codemirror/theme-one-dark';
import { saveProblemCodeDraft } from '@/app/actions';
import { DebugVisualizeHelp } from '@/components/debug-visualize-help';
import { PythonTutorDialog } from '@/components/python-tutor-dialog';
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

const setBreakpointLines = StateEffect.define<number[]>();
const setDebugLine = StateEffect.define<{ line: number; error?: boolean } | null>();

class BreakpointMarker extends GutterMarker {
  elementClass = 'cm-breakpoint';
}

const breakpointMarker = new BreakpointMarker();

const breakpointField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(markers, tr) {
    let next = markers.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setBreakpointLines)) continue;
      const ranges = effect.value
        .filter((line) => line >= 1 && line <= tr.state.doc.lines)
        .sort((a, b) => a - b)
        .map((line) => breakpointMarker.range(tr.state.doc.line(line).from));
      next = RangeSet.of(ranges, true);
    }
    return next;
  },
});

const debugLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setDebugLine)) continue;
      if (!effect.value) {
        next = Decoration.none;
        continue;
      }
      const lineNumber = Math.min(Math.max(1, effect.value.line), tr.state.doc.lines);
      const line = tr.state.doc.line(lineNumber);
      next = Decoration.set([
        Decoration.line({
          class: effect.value.error ? 'cm-error-line' : 'cm-debug-line',
        }).range(line.from),
      ]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function breakpointGutter(onToggle: (line: number) => void): Extension {
  return gutter({
    class: 'cm-breakpoint-gutter',
    markers: (view) => view.state.field(breakpointField),
    initialSpacer: () => breakpointMarker,
    domEventHandlers: {
      mousedown(view, line) {
        onToggle(view.state.doc.lineAt(line.from).number);
        return true;
      },
    },
  });
}

const editorTheme = EditorView.theme(
  {
    '&': { height: '100%', color: '#e2e8f0', backgroundColor: '#0b0d12' },
    '.cm-scroller': {
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: '12.5px',
      lineHeight: '1.65',
    },
    '.cm-content': { padding: '8px 0', caretColor: '#e2e8f0' },
    '.cm-gutters': { backgroundColor: '#0b0d12', border: 'none', color: '#4b5563' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 10px' },
    '.cm-breakpoint-gutter': { width: '16px' },
    '.cm-breakpoint': { width: '16px', cursor: 'pointer' },
    '.cm-breakpoint::before': {
      content: '""',
      display: 'block',
      width: '8px',
      height: '8px',
      margin: '5px auto 0',
      borderRadius: '9999px',
      backgroundColor: '#f87171',
    },
    '.cm-debug-line': {
      backgroundColor: 'rgba(245, 158, 11, 0.14)',
      boxShadow: 'inset 2px 0 0 #f59e0b',
    },
    '.cm-error-line': {
      backgroundColor: 'rgba(244, 63, 94, 0.12)',
      boxShadow: 'inset 2px 0 0 #f43f5e',
    },
    '&.cm-focused': { outline: 'none' },
  },
  { dark: true },
);

type Status = 'idle' | 'running' | 'paused' | 'finished';
type ResultState = 'ok' | 'error' | null;
type PanelTab = 'output' | 'variables' | 'stack';

export interface PythonCodePaneHandle {
  getCode(): string;
}

export const PythonCodePane = forwardRef<
  PythonCodePaneHandle,
  {
    problemId: number;
    initialCode: string | null;
    starterCode: string | null;
  }
>(function PythonCodePane({ problemId, initialCode, starterCode }, ref) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [editableCompartment] = useState(() => new Compartment());
  const onToggleRef = useRef<(line: number) => void>(() => {});
  const seedRef = useRef(initialCode ?? starterCode ?? '');
  const [measured, setMeasured] = useState(false);
  const dirtyRef = useRef(false);
  const programmaticRef = useRef(false);
  const lockedRef = useRef(false);
  const breakpointsRef = useRef<number[]>([]);

  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [resultState, setResultState] = useState<ResultState>(null);
  const [output, setOutput] = useState('');
  const [frames, setFrames] = useState<DebugFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [tab, setTab] = useState<PanelTab>('output');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [tutorCode, setTutorCode] = useState<string | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      getCode: () => viewRef.current?.state.doc.toString() ?? seedRef.current,
    }),
    [],
  );

  const applyBreakpoints = useCallback((next: number[]) => {
    breakpointsRef.current = next;
    setBreakpoints(next);
    viewRef.current?.dispatch({ effects: setBreakpointLines.of(next) });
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
    if (!measured) return;
    const host = hostRef.current;
    if (!host) return;

    const initialDoc = seedRef.current;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleSave = (text: string) => {
      if (saveTimer) clearTimeout(saveTimer);
      setSaveState('saving');
      saveTimer = setTimeout(() => {
        saveTimer = null;
        void saveProblemCodeDraft({ problemId, code: text }).then((result) => {
          setSaveState(result.ok ? 'saved' : 'error');
        });
      }, 700);
    };

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initialDoc,
        extensions: [
          lineNumbers(),
          highlightSpecialChars(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          python(),
          oneDark,
          editorTheme,
          placeholder('Write your solution here…'),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          breakpointField,
          debugLineField,
          breakpointGutter((line) => onToggleRef.current(line)),
          editableCompartment.of(EditorView.editable.of(true)),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || programmaticRef.current) return;
            dirtyRef.current = true;
            scheduleSave(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;

    return () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        if (dirtyRef.current) {
          void saveProblemCodeDraft({ problemId, code: view.state.doc.toString() });
        }
      }
      view.destroy();
      viewRef.current = null;
    };
  }, [editableCompartment, measured, problemId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => viewRef.current?.requestMeasure());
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
    if (view.state.doc.length !== 0) return;
    programmaticRef.current = true;
    view.dispatch({ changes: { from: 0, insert: starterCode } });
    programmaticRef.current = false;
  }, [initialCode, starterCode]);

  useEffect(() => {
    const locked = status === 'running' || status === 'paused';
    lockedRef.current = locked;
    viewRef.current?.dispatch({
      effects: editableCompartment.reconfigure(EditorView.editable.of(!locked)),
    });
  }, [editableCompartment, status]);

  useEffect(() => {
    return () => {
      abortPythonDebug();
    };
  }, []);

  const setLineHighlight = (line: number | null, error = false) => {
    viewRef.current?.dispatch({ effects: setDebugLine.of(line ? { line, error } : null) });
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
      setTab('variables');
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

  const code = () => viewRef.current?.state.doc.toString() ?? '';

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

  const handleReset = () => {
    if (status === 'running' || status === 'paused') return;
    if (!window.confirm('Reset the editor to the starter code? Your current code will be replaced.')) return;
    const view = viewRef.current;
    if (!view) return;
    const text = starterCode ?? '';
    programmaticRef.current = true;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    programmaticRef.current = false;
    dirtyRef.current = true;
    setStatus('idle');
    setResultState(null);
    setOutput('');
    setFrames([]);
    setLineHighlight(null);
    void saveProblemCodeDraft({ problemId, code: text }).then((result) => {
      setSaveState(result.ok ? 'saved' : 'error');
    });
  };

  const paused = status === 'paused';
  const selectedFrame = frames[frameIndex] ?? frames[0];
  const statusText =
    status === 'running'
      ? 'Running…'
      : paused
        ? `Paused · line ${frames[0]?.line ?? '—'}`
        : resultState === 'ok'
          ? 'Finished'
          : resultState === 'error'
            ? 'Stopped on error'
            : breakpoints.length > 0
              ? `${breakpoints.length} breakpoint${breakpoints.length === 1 ? '' : 's'}`
              : 'Click the gutter for breakpoints';

  return (
    <section
      aria-label="Python editor"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel"
    >
      <div className="flex items-center justify-between gap-2 border-b border-panel-border px-3 py-2">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Python 3</span>
        <span className="flex items-center gap-2 text-[11px] text-muted">
          {saveState === 'saving' && <span>Saving…</span>}
          {saveState === 'saved' && <span>Saved</span>}
          {saveState === 'error' && <span className="text-rose-300">Save failed</span>}
          <button
            type="button"
            onClick={handleReset}
            disabled={status === 'running' || status === 'paused'}
            className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 transition-colors hover:border-slate-500 hover:text-slate-200 disabled:cursor-default disabled:opacity-40"
          >
            Reset
          </button>
        </span>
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

      <div className="shrink-0 border-t border-panel-border">
        <div className="flex items-center gap-1 px-2 py-1.5">
          {(['output', 'variables', 'stack'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                'cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium capitalize transition-colors',
                tab === value ? 'bg-accent/20 text-accent' : 'text-muted hover:text-slate-200',
              )}
            >
              {value}
              {value === 'variables' && frames.length > 0 ? ` (${selectedFrame?.locals.length ?? 0})` : ''}
              {value === 'stack' && frames.length > 0 ? ` (${frames.length})` : ''}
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

        <div className="h-40 overflow-auto border-t border-panel-border bg-[#0b0d12]">
          {tab === 'output' && (
            <pre className="px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-slate-200">
              {output || (
                <span className="text-muted">
                  Run your solution or start a debug session — output appears here.
                </span>
              )}
            </pre>
          )}

          {tab === 'variables' && (
            <div className="px-3 py-2">
              {!paused || !selectedFrame ? (
                <p className="text-[11.5px] text-muted">
                  Variables appear here when execution pauses.
                </p>
              ) : selectedFrame.locals.length === 0 ? (
                <p className="text-[11.5px] text-muted">No local variables in this frame.</p>
              ) : (
                <table className="w-full text-left font-mono text-[11.5px]">
                  <tbody>
                    {selectedFrame.locals.map((local) => (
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
              )}
            </div>
          )}

          {tab === 'stack' && (
            <div className="py-1">
              {!paused || frames.length === 0 ? (
                <p className="px-3 py-1 text-[11.5px] text-muted">
                  The call stack appears here when execution pauses.
                </p>
              ) : (
                frames.map((frame, index) => (
                  <button
                    key={`${frame.function}-${frame.line}-${index}`}
                    type="button"
                    onClick={() => setFrameIndex(index)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 px-3 py-1 text-left font-mono text-[11.5px] transition-colors',
                      index === frameIndex
                        ? 'bg-accent/15 text-accent'
                        : 'text-slate-300 hover:bg-white/5',
                    )}
                  >
                    <span>{frame.function}</span>
                    <span className="ml-auto text-[10.5px] text-muted">line {frame.line}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {tutorCode !== null && (
        <PythonTutorDialog code={tutorCode} onClose={() => setTutorCode(null)} />
      )}
    </section>
  );
});
