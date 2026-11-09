'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type * as Monaco from 'monaco-editor';
import { loadMonaco } from '@/lib/load-monaco';
import { monacoBlockLanguage } from '@/lib/notebook-blocks';
import type { PythonLanguageStatus } from '@/lib/python-language-client';

/** Only mounted while this block is being edited. Each block owns a disposable model. */
export function NotebookCodeEditor({ value, language, onChange, focused, languageControl, runControl, output, scale = 1 }: {
  value: string; language: string; onChange: (value: string) => void; focused: boolean;
  scale?: number; languageControl?: ReactNode; runControl?: ReactNode; output?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null), model = useRef<Monaco.editor.ITextModel | null>(null), api = useRef<typeof Monaco | null>(null);
  const latest = useRef(value), change = useRef(onChange), applying = useRef(false);
  const surface = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(() => Math.max(100, value.split('\n').length * 21 + 16));
  const [fitCode, setFitCode] = useState(true), [languageRequested, setLanguageRequested] = useState(false);
  const [fullscreen, setFullscreen] = useState(false), [fullscreenError, setFullscreenError] = useState('');
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [suggestions, setSuggestions] = useState(true), [status, setStatus] = useState<PythonLanguageStatus>('loading');
  useEffect(() => { latest.current = value; change.current = onChange; }, [value, onChange]);
  useEffect(() => {
    let cancelled = false, dispose = () => {};
    void loadMonaco().then(({ monaco }) => {
      if (cancelled || !host.current) return;
      api.current = monaco;
      const document = monaco.editor.createModel(latest.current, 'plaintext', monaco.Uri.parse(`file:///notebook/${crypto.randomUUID()}/untitled`));
      const editor = monaco.editor.create(host.current, {
        model: document, theme: 'leet-anki', automaticLayout: true, fontSize: 13, lineHeight: 21,
        minimap: { enabled: false }, scrollBeyondLastLine: false, tabSize: 4, insertSpaces: true,
        detectIndentation: false, autoIndent: 'full', autoClosingBrackets: 'always', autoClosingQuotes: 'always',
        padding: { top: 8, bottom: 8 }, lineNumbersMinChars: 3, contextmenu: true,
        guides: { indentation: true, bracketPairs: true }, bracketPairColorization: { enabled: true },
        fixedOverflowWidgets: true, ariaLabel: 'Code block editor', accessibilitySupport: 'auto',
      });
      document.updateOptions({ tabSize: 4, insertSpaces: true });
      view.current = editor; model.current = document;
      const content = document.onDidChangeContent(() => { if (!applying.current) change.current(document.getValue()); });
      dispose = () => { content.dispose(); editor.dispose(); document.dispose(); view.current = null; model.current = null; };
      try { setSuggestions(localStorage.getItem('notebook-code-suggestions') !== 'off'); } catch { /* Storage is optional. */ }
      setReady(true);
    }).catch(() => { if (!cancelled) setError('Code editor could not load. You can keep editing below.'); });
    return () => { cancelled = true; dispose(); };
  }, []);
  useEffect(() => {
    const editor = view.current;
    if (!ready || !editor || !fitCode || fullscreen) return;
    const fit = () => setHeight(Math.max(100, editor.getContentHeight()));
    const subscription = editor.onDidContentSizeChange(fit);
    fit();
    return () => subscription.dispose();
  }, [ready, fitCode, fullscreen]);
  useEffect(() => { if (ready) { view.current?.updateOptions({ fontSize: 13 * scale, lineHeight: Math.round(21 * scale) }); view.current?.layout(); } }, [ready, scale]);
  useEffect(() => {
    if (!ready || !model.current || !api.current) return;
    api.current.editor.setModelLanguage(model.current, monacoBlockLanguage(language));
  }, [ready, language]);
  useEffect(() => {
    const document = model.current;
    if (!ready || !document || document.getValue() === value) return;
    applying.current = true;
    document.setValue(value);
    applying.current = false;
  }, [ready, value]);
  useEffect(() => {
    if (!ready || !view.current) return;
    view.current.updateOptions({
      quickSuggestions: suggestions ? { other: 'on', comments: 'off', strings: 'off' } : false,
      suggestOnTriggerCharacters: suggestions, parameterHints: { enabled: suggestions },
      wordBasedSuggestions: language === 'python' ? 'off' : 'currentDocument',
    });
    if (!suggestions) view.current.trigger('settings', 'hideSuggestWidget', {});
  }, [ready, suggestions, language]);
  useEffect(() => {
    const element = surface.current;
    const update = () => { setFullscreen(document.fullscreenElement === element); view.current?.layout(); };
    document.addEventListener('fullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      if (document.fullscreenElement === element) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggleFullscreen = async () => {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === surface.current) await document.exitFullscreen();
      else {
        if (!surface.current?.requestFullscreen) throw new Error('Unavailable');
        if (area.current) setHeight(area.current.getBoundingClientRect().height);
        await surface.current.requestFullscreen();
      }
      view.current?.focus();
    } catch { setFullscreenError('Full screen is unavailable here. Turn off Fit code to resize the editor manually.'); }
  };
  useEffect(() => {
    if (ready && focused) view.current?.focus();
  }, [ready, focused]);
  const languageActive = language === 'python' && (focused || languageRequested);
  useEffect(() => {
    if (!ready || !languageActive || !view.current || !api.current) return;
    let cancelled = false, service: { dispose(): void } | undefined;
    void import('@/lib/python-language-client').then(({ createPythonLanguageService }) => {
      if (!cancelled && view.current && api.current) service = createPythonLanguageService(api.current, view.current, setStatus);
    }).catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; service?.dispose(); };
  }, [ready, languageActive]);
  const languageStatus = languageActive ? status === 'ready' ? 'Python suggestions, hover help & checks ready' : status === 'error' ? 'Python checks unavailable' : 'Loading Python checks…' : 'Syntax highlighting · Hover to load Python help · Ctrl+Space for suggestions';
  return <div ref={surface} role="group" aria-label={fullscreen ? 'Fullscreen code editor' : 'Code editor'} onPointerEnter={() => setLanguageRequested(true)} className={`flex min-w-0 flex-col overflow-hidden border border-panel-border bg-[#0b0d12] ${fullscreen ? 'h-screen w-screen rounded-none' : 'rounded-lg'}`}>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-panel-border bg-[#12141a] px-3 py-2 text-[11px] text-muted">
      <div className="flex min-w-0 items-center gap-2">{languageControl}<span title={languageStatus} aria-label={languageStatus} className={`h-1.5 w-1.5 rounded-full ${languageActive ? status === 'ready' ? 'bg-emerald-400' : status === 'error' ? 'bg-amber-400' : 'animate-pulse bg-accent' : 'bg-slate-500'}`} /></div>
      <div className="flex shrink-0 items-center gap-2">
        {!fullscreen && <button type="button" role="switch" aria-label="Fit code block to content" aria-checked={fitCode} title={fitCode ? 'Show all code; turn off to resize manually' : 'Expand the editor to show all code'} onClick={() => { if (area.current) setHeight(area.current.getBoundingClientRect().height); setFitCode(!fitCode); }} className={`rounded px-1.5 py-1 hover:bg-white/5 ${fitCode ? 'text-accent' : ''}`}>Fit code: {fitCode ? 'On' : 'Off'}</button>}
        <button type="button" role="switch" aria-label="Code block automatic suggestions" aria-checked={suggestions} title="Automatic suggestions; Ctrl+Space opens suggestions manually" onClick={() => { const next = !suggestions; setSuggestions(next); try { localStorage.setItem('notebook-code-suggestions', next ? 'on' : 'off'); } catch { /* Optional preference. */ } }} className={`rounded px-1.5 py-1 hover:bg-white/5 ${suggestions ? 'text-emerald-300' : ''}`}>Auto: {suggestions ? 'On' : 'Off'}</button>
        <button type="button" aria-label={fullscreen ? 'Exit full screen code editor' : 'Open full screen code editor'} aria-pressed={fullscreen} title={fullscreen ? 'Exit full screen · Esc' : 'Use the full screen for this block'} onClick={() => void toggleFullscreen()} className="rounded px-1.5 py-1 hover:bg-white/5 hover:text-white">{fullscreen ? '↙ Exit full screen' : '⛶ Full screen'}</button>
        {runControl}
      </div>
    </div>
    {fullscreenError && <p role="status" className="px-3 py-2 text-xs text-amber-200">{fullscreenError}</p>}
    {!ready && !error && <p className="px-3 py-4 text-xs text-muted">Loading code editor…</p>}
    <div ref={area} data-testid="notebook-code-area" className={fullscreen ? 'min-h-0 flex-1 overflow-hidden' : fitCode ? 'shrink-0 overflow-hidden' : 'min-h-[100px] resize-y overflow-hidden'} style={fullscreen ? undefined : { height }}>
      {error ? <><p role="status" className="p-3 text-xs text-amber-200">{error}</p><textarea aria-label="Code block fallback editor" autoFocus value={value} onChange={(event) => onChange(event.target.value)} spellCheck={false} className="h-full w-full bg-transparent p-3 font-mono text-sm outline-none" /></> : <div ref={host} className="h-full w-full" />}
    </div>
    {output && <div className="max-h-[28vh] shrink-0 overflow-auto border-t border-panel-border">{output}</div>}
  </div>;
}
