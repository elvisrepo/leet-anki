'use client';

import { useState, type ReactNode } from 'react';
import { runPython } from '@/lib/python-runner';

export function PythonRunPanel({ code, children }: { code: string; children?: (parts: { runControl: ReactNode; output: ReactNode }) => ReactNode }) {
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    if (running) return;
    setRunning(true);
    setResult(null);
    setLoading(true);
    const res = await runPython(code);
    setRunning(false);
    setLoading(false);
    setResult(res.ok ? { ok: true, text: res.output } : { ok: false, text: res.error });
  };

  const runControl = <button
    type="button" onClick={run} disabled={running}
    title="Run Python in your browser · 12-second limit"
    className="cursor-pointer rounded-md border border-emerald-400/25 bg-emerald-400/5 px-2.5 py-1 text-[11px] text-emerald-300 transition-colors hover:bg-emerald-400/10 disabled:cursor-default disabled:opacity-50"
  >{running ? 'Running…' : '▶ Run'}</button>;
  const output = result ? <pre className={`${children ? '' : 'max-h-64 overflow-auto'} bg-[#0b0d12] px-3 py-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap ${result.ok ? 'text-slate-200' : 'text-rose-300'}`}>{result.text || (result.ok ? '(no output)' : 'Unknown error')}</pre> : null;
  if (children) return children({ runControl, output });
  return <div className="border-t border-panel-border">
    <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
      {runControl}
      {running && <span className="text-[11px] text-muted">{loading ? 'Loading Python runtime… (first run only, cached after)' : 'Executing…'}</span>}
      {!running && !result && <span className="text-[11px] text-muted">runs in your browser (Pyodide) · 12s limit</span>}
    </div>
    {output && <div className="border-t border-panel-border">{output}</div>}
  </div>;
}
