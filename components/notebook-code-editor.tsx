'use client';
import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import { loadMonaco } from '@/lib/load-monaco';
import { monacoBlockLanguage } from '@/lib/notebook-blocks';
import type { PythonLanguageStatus } from '@/lib/python-language-client';

/** Only mounted while this block is being edited. Each block owns a disposable model. */
export function NotebookCodeEditor({ value, language, onChange, focused }: {
  value: string; language: string; onChange: (value: string) => void; focused: boolean;
}) {
  const host = useRef<HTMLDivElement>(null), view = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null), model = useRef<Monaco.editor.ITextModel | null>(null), api = useRef<typeof Monaco | null>(null);
  const latest = useRef(value), change = useRef(onChange), applying = useRef(false);
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [suggestions, setSuggestions] = useState(true), [expanded, setExpanded] = useState(false), [status, setStatus] = useState<PythonLanguageStatus>('loading');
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
    if (!ready || !view.current || !host.current) return;
    const editor = view.current, element = host.current;
    const resize = () => { element.style.height = `${expanded ? Math.min(640, window.innerHeight * 0.7) : Math.min(420, Math.max(140, editor.getContentHeight()))}px`; editor.layout(); };
    resize(); const listener = editor.onDidContentSizeChange(resize);
    return () => listener.dispose();
  }, [ready, expanded]);
  useEffect(() => {
    if (ready && focused) view.current?.focus();
  }, [ready, focused]);
  useEffect(() => {
    if (!ready || !focused || language !== 'python' || !view.current || !api.current) return;
    let cancelled = false, service: { dispose(): void } | undefined;
    void import('@/lib/python-language-client').then(({ createPythonLanguageService }) => {
      if (!cancelled && view.current && api.current) service = createPythonLanguageService(api.current, view.current, setStatus);
    }).catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; service?.dispose(); };
  }, [ready, focused, language]);
  return <div className="overflow-hidden rounded-b-lg bg-[#0b0d12]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border px-3 py-1.5 text-[10px] text-muted"><span>{language === 'python' && focused ? status === 'ready' ? 'Python suggestions & checks ready' : status === 'error' ? 'Python checks unavailable' : 'Loading Python checks…' : 'Syntax editor · Ctrl+Space for suggestions'}</span><div className="flex gap-2"><button type="button" role="switch" aria-label="Code block automatic suggestions" aria-checked={suggestions} onClick={() => { const next = !suggestions; setSuggestions(next); try { localStorage.setItem('notebook-code-suggestions', next ? 'on' : 'off'); } catch { /* Optional preference. */ } }} className={suggestions ? 'text-emerald-300' : ''}>Auto: {suggestions ? 'On' : 'Off'}</button><button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Compact' : 'Expand'}</button></div></div>
    {!ready && !error && <p className="px-3 py-4 text-xs text-muted">Loading code editor…</p>}
    {error ? <><p role="status" className="p-3 text-xs text-amber-200">{error}</p><textarea aria-label="Code block fallback editor" autoFocus value={value} onChange={(event) => onChange(event.target.value)} spellCheck={false} rows={8} className="w-full bg-transparent p-3 font-mono text-sm outline-none" /></> : <div ref={host} className="min-h-[140px] w-full" />}
  </div>;
}
