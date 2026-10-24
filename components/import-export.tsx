'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { parseAndValidate, summarize } from '@/lib/backup';
import type { ApplyImportResult } from '@/app/actions';
import { notifyKnowledgeChanged } from './knowledge-context';
import { Button } from '@/components/ui';
import type { PreviewImportResult } from '@/app/actions';

type FileState =
  | { phase: 'idle' }
  | { phase: 'previewed'; fileName: string; raw: string; preview: Extract<PreviewImportResult, { ok: true }> }
  | { phase: 'error'; fileName: string; errors: string[] };

export function ImportExport() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<FileState>({ phase: 'idle' });
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onFileChange(file: File | undefined) {
    if (!file) return;
    setResult(null);
    if (file.size > 500_000_000) { setState({ phase: 'error', fileName: file.name, errors: ['Backup exceeds the 500 MB import limit.'] }); return; }
    file.text().then((raw) => {
      startTransition(async () => {
        const parsed = parseAndValidate(raw);
        const preview = parsed.ok ? { ok: true as const, summary: summarize(parsed.payload), exportedAt: parsed.payload.exportedAt } : parsed;
        if (preview.ok) {
          setState({ phase: 'previewed', fileName: file.name, raw, preview });
        } else {
          setState({ phase: 'error', fileName: file.name, errors: preview.errors });
        }
      });
    });
  }

  function confirmImport() {
    if (state.phase !== 'previewed') return;
    startTransition(async () => {
      let applied: ApplyImportResult;
      try { const response = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: state.raw }); applied = await response.json(); } catch { applied = { ok: false, errors: ['Could not upload backup. Try again.'] }; }
      if (applied.ok) {
        notifyKnowledgeChanged();
        setResult(
          `Imported ${applied.progress} progress rows and ${applied.attempts} attempts` +
            (applied.boards !== undefined ? ` and ${applied.boards} design boards` : '') +
            (applied.journalEntries !== undefined
              ? ` and ${applied.journalEntries} journal entries`
              : '') +
            (applied.solutionNotes !== undefined ? ` and ${applied.solutionNotes} solution documents` : '') +
            (applied.knowledgeNotes !== undefined ? ` and ${applied.knowledgeNotes} notes` : '') +
            (applied.studyResources !== undefined ? ` and ${applied.studyResources} study materials` : '') +
            (applied.skippedSlugs.length > 0
              ? ` · skipped ${applied.skippedSlugs.length} unknown problem(s)`
              : ''),
        );
        setState({ phase: 'idle' });
        if (fileInput.current) fileInput.current.value = '';
        router.refresh();
      } else {
        setState({ phase: 'error', fileName: state.fileName, errors: applied.errors });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/export" download>
          <Button variant="secondary">Export JSON</Button>
        </a>
        <span className="text-xs text-muted">
          Progress, attempts (including solution code and sketches), settings and design boards —
          keyed by problem slug; journal entries and solution documents include their images (embedded as base64).
          Study materials include uploaded PDFs, chapter notes, positions, and annotations. Attempts include AI review history and submitted sketch images. Pending AI jobs restore as interrupted and never restart automatically. Video replays stay in the local recording folder and are not included.
        </span>
      </div>

      <div className="border-t border-panel-border pt-4">
        <div className="mb-2 text-xs font-medium text-slate-200">Import backup</div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={(e) => onFileChange(e.target.files?.[0])}
          disabled={pending}
          className="block w-full cursor-pointer rounded-lg border border-panel-border bg-transparent px-3 py-2 text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200"
        />

        {state.phase === 'previewed' && (
          <div className="mt-3 rounded-lg border border-panel-border bg-white/[0.03] p-3 text-xs">
            <div className="font-medium text-slate-200">{state.fileName}</div>
            <div className="mt-1 text-muted">
              Exported {new Date(state.preview.exportedAt).toLocaleString()} ·{' '}
              {state.preview.summary.progress} progress rows · {state.preview.summary.attempts}{' '}
              attempts ·{' '}
              {state.preview.summary.boards !== undefined
                ? `${state.preview.summary.boards} design boards · `
                : ''}
              {state.preview.summary.journalEntries !== undefined
                ? `${state.preview.summary.journalEntries} journal entries · `
                : ''}
              {state.preview.summary.solutionNotes !== undefined ? `${state.preview.summary.solutionNotes} solution documents · ` : ''}
              {state.preview.summary.knowledgeNotes !== undefined ? `${state.preview.summary.knowledgeNotes} notes · ` : ''}
              {state.preview.summary.studyResources !== undefined ? `${state.preview.summary.studyResources} study materials · ` : ''}
              timezone {state.preview.summary.settings.timezone}
            </div>
            <p className="mt-2 text-amber-300">
              Import replaces all current progress and attempts (settings included)
              {state.preview.summary.boards !== undefined ? ', design boards' : ''}
              {state.preview.summary.journalEntries !== undefined ? ', journal entries' : ''}
              {state.preview.summary.solutionNotes !== undefined ? ', solution documents' : ''}
              {state.preview.summary.knowledgeNotes !== undefined ? ', notes' : ''}
              {state.preview.summary.studyResources !== undefined ? ', and study materials including their files and notes' : ''}.
            </p>
            <div className="mt-3 flex items-center gap-3">
              <Button size="sm" onClick={confirmImport} disabled={pending}>
                {pending ? 'Importing…' : 'Confirm import'}
              </Button>
              <button
                type="button"
                className="cursor-pointer text-xs text-muted hover:text-slate-200"
                onClick={() => {
                  setState({ phase: 'idle' });
                  if (fileInput.current) fileInput.current.value = '';
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {state.phase === 'error' && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            <div className="font-medium">Could not import {state.fileName}</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {state.errors.slice(0, 5).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {state.errors.length > 5 && <li>…and {state.errors.length - 5} more</li>}
            </ul>
          </div>
        )}

        {result && (
          <p className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            {result}
          </p>
        )}
      </div>
    </div>
  );
}
