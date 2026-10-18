'use client';

import { useState } from 'react';
import { runPython } from '@/lib/python-runner';

export function PythonRunPanel({ code }: { code: string }) {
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

  return (
    <div className="border-t border-panel-border">
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="cursor-pointer rounded border border-panel-border px-2 py-0.5 text-[11px] text-emerald-300 transition-colors hover:border-emerald-500/60 hover:bg-emerald-500/10 disabled:cursor-default disabled:opacity-50"
        >
          {running ? 'Running…' : '▶ Run'}
        </button>
        {running && (
          <span className="text-[11px] text-muted">
            {loading ? 'Loading Python runtime… (first run only, cached after)' : 'Executing…'}
          </span>
        )}
        {!running && !result && (
          <span className="text-[11px] text-muted">runs in your browser (Pyodide) · 12s limit</span>
        )}
      </div>
      {result && (
        <pre
          className={`max-h-64 overflow-auto border-t border-panel-border bg-[#0b0d12] px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap ${
            result.ok ? 'text-slate-200' : 'text-rose-300'
          }`}
        >
          {result.text || (result.ok ? '(no output)' : 'Unknown error')}
        </pre>
      )}
    </div>
  );
}
