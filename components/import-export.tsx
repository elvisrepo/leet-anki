'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { parseAndValidate, summarize, type ImportSummary } from '@/lib/backup';
import type { ApplyImportResult } from '@/app/actions';
import { notifyKnowledgeChanged } from './knowledge-context';
import { Button } from '@/components/ui';
import { DeviceRecovery } from './device-recovery';
import { MAX_JSON_BACKUP_BYTES, MAX_ARCHIVE_BYTES } from '@/lib/backup-limits';

type FileState =
  | { phase: 'idle' }
  | { phase: 'reading'; fileName: string }
  | { phase: 'previewed'; fileName: string; file: File; archive: boolean; summary: ImportSummary; exportedAt: string; inventory?: { recordings: number; recordingBytes: number; desktop: boolean; workingCode: number; bookmarks?: number } }
  | { phase: 'error'; fileName: string; errors: string[] };

export function ImportExport() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  const [state, setState] = useState<FileState>({ phase: 'idle' });
  const [result, setResult] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const [restoreDesktop, setRestoreDesktop] = useState(false);
  const [inspection, setInspection] = useState<{ estimatedBytes: number; pdfs: number; recordings: number; workingCode: number; desktop: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [exportError, setExportError] = useState('');
  const reading = state.phase === 'reading';
  const size = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  async function inspectExport() {
    setChecking(true); setExportError('');
    try {
      const response = await fetch('/api/export?inspect=1', { cache: 'no-store' });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || 'Could not inspect this workspace.');
      setInspection(value);
    } catch (error) { setExportError(error instanceof Error ? error.message : 'Could not inspect this workspace.'); }
    finally { setChecking(false); }
  }

  async function onFileChange(file: File | undefined) {
    if (!file || pending) return;
    const id = ++requestId.current;
    setResult(null);
    const archive = file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip';
    if (file.size > (archive ? MAX_ARCHIVE_BYTES : MAX_JSON_BACKUP_BYTES)) { setState({ phase: 'error', fileName: file.name, errors: [archive ? 'Backup exceeds the 10 GB archive limit.' : 'JSON backup exceeds the 500 MB limit.'] }); return; }
    setState({ phase: 'reading', fileName: file.name });
    try {
      if (archive) {
        const { openBackupArchive } = await import('@/lib/backup-archive');
        const opened = await openBackupArchive(file);
        try {
          if (id !== requestId.current) return;
          const payload = opened.manifest.payload;
          const workspace = opened.manifest.workspace;
          setRestoreDesktop(Boolean(workspace?.desktop || workspace?.browser));
          setState({ phase: 'previewed', fileName: file.name, file, archive, summary: summarize(payload), exportedAt: payload.exportedAt,
            ...(workspace ? { inventory: { recordings: opened.recordings.size, recordingBytes: Object.values(workspace.recordings).reduce((sum, row) => sum + row.byteSize, 0), desktop: Boolean(workspace.desktop), workingCode: workspace.workingCode.length, bookmarks: workspace.browser?.bookmarks.length } } : {}) });
        } finally { await opened.close(); }
      } else {
        const parsed = parseAndValidate(await file.text());
        if (id !== requestId.current) return;
        if (parsed.ok) setState({ phase: 'previewed', fileName: file.name, file, archive, summary: summarize(parsed.payload), exportedAt: parsed.payload.exportedAt });
        else setState({ phase: 'error', fileName: file.name, errors: parsed.errors });
      }
    } catch (error) { if (id === requestId.current) setState({ phase: 'error', fileName: file.name, errors: [error instanceof Error ? error.message : 'Could not read this backup.'] }); }
  }
  function cancel() { requestId.current++; setState({ phase: 'idle' }); if (fileInput.current) fileInput.current.value = ''; }
  function confirmImport() {
    if (state.phase !== 'previewed' || pending) return;
    const selected = state;
    startTransition(async () => {
      let applied: ApplyImportResult;
      try {
        const response = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': selected.archive ? 'application/zip' : 'application/json', 'X-Restore-Desktop': restoreDesktop ? '1' : '0' }, body: selected.file });
        applied = await response.json();
      } catch { applied = { ok: false, errors: ['Could not upload the backup. Please try again.'] }; }
      if (applied.ok) {
        notifyKnowledgeChanged();
        setResult(`Backup restored: ${applied.progress} progress records and ${applied.attempts} attempts${applied.studyResources !== undefined ? `, plus ${applied.studyResources} study materials` : ''}${applied.recordings ? ` and ${applied.recordings} recording files` : ''}.${applied.desktopRestored || applied.bookmarksRestored ? ' Close and reopen LeetAnki to apply the restored desktop preferences.' : ''}${applied.skippedSlugs.length ? ` ${applied.skippedSlugs.length} unknown problems were skipped.` : ''}${applied.warnings?.length ? ` ${applied.warnings.join(' ')}` : ''}`);
        cancel(); router.refresh();
      } else setState({ phase: 'error', fileName: selected.fileName, errors: applied.errors });
    });
  }
  const counts: [string, number | undefined][] = state.phase === 'previewed' ? [
    ['Recall cards', state.summary.recallCards], ['Learning points', state.summary.mistakes], ['Progress records', state.summary.progress], ['Attempts', state.summary.attempts], ['Design boards', state.summary.boards], ['Journal entries', state.summary.journalEntries], ['Solution notes', state.summary.solutionNotes], ['Notes', state.summary.knowledgeNotes], ['Study materials', state.summary.studyResources], ['Chapters & lessons', state.summary.studyUnits], ['Recording files', state.inventory?.recordings], ['Working code', state.inventory?.workingCode], ['Browser bookmarks', state.inventory?.bookmarks],
  ] : [];

  return <div className="space-y-5">
    <section className="overflow-hidden rounded-xl border border-accent/25 bg-panel" aria-labelledby="portable-backup-title">
      <div className="p-5 sm:p-6"><div className="mb-3 flex flex-wrap items-center gap-2"><h3 id="portable-backup-title" className="text-sm font-semibold text-white">Workspace backup</h3><span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">PDFs + recordings</span></div><p className="max-w-xl text-sm leading-relaxed text-muted">One portable archive with your saved application data, books, coding and behavioral recordings, working code, desktop layout, and browser bookmarks. Save your work and finish logging active recordings first. Keep a copy outside this computer.</p><div className="my-4 flex flex-wrap gap-2">{['Progress & code', 'Notes & drawings', 'Books & PDFs', 'Saved recordings', 'Desktop layout', 'AI feedback'].map((item) => <span key={item} className="rounded-md border border-panel-border px-2 py-1 text-[11px] text-slate-300">{item}</span>)}</div><a href="/api/export" download className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white outline-none transition-colors hover:bg-[#7a6bf0] focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5" /></svg>Download backup <span className="ml-2 text-xs text-white/70">.zip</span></a><button type="button" disabled={checking} onClick={inspectExport} className="ml-3 mt-3 rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200 disabled:opacity-50">{checking ? 'Checking…' : 'Check contents & size'}</button>{inspection && <p className="mt-3 text-xs text-muted">Estimated {size(inspection.estimatedBytes)} · {inspection.pdfs} PDFs · {inspection.recordings} recording files · {inspection.workingCode} working code files · Desktop layout: {inspection.desktop ? 'included' : 'not saved yet'}. Contents can change until downloaded.</p>}{exportError && <p role="alert" className="mt-3 text-xs text-rose-300">{exportError}</p>}</div>
      <p className="border-t border-panel-border bg-background/30 px-5 py-3 text-xs leading-relaxed text-muted sm:px-6">Includes saved attempt recordings and a portable application-data snapshot. API connection secrets, browser sign-ins, cached pages, and unlogged recording files are excluded. Use Device recovery below for local drafts and view preferences. This is separate from the raw database snapshots below.</p>
    </section>
    <DeviceRecovery />
    <section className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" aria-labelledby="import-backup-title">
      <h3 id="import-backup-title" className="text-sm font-semibold text-white">Restore from a backup</h3><p className="mt-1.5 text-xs leading-relaxed text-muted">Choose a ZIP backup or an older JSON backup. You’ll review its contents before replacing any data.</p>
      <div onDragOver={(event) => { event.preventDefault(); if (!pending) setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }} onDrop={(event) => { event.preventDefault(); setDragging(false); if (!pending) void onFileChange(event.dataTransfer.files[0]); }} className={`mt-4 rounded-lg border border-dashed p-5 text-center transition-colors ${dragging ? 'border-accent bg-accent/10' : 'border-slate-700 bg-background/40'}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="mx-auto mb-2 h-6 w-6 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m-4 4 4-4 4 4M4 16v5h16v-5" /></svg>
        <p className="mb-3 text-xs text-muted">Drop a backup here, or choose a file</p><Button type="button" size="sm" variant="secondary" disabled={pending || reading} onClick={() => fileInput.current?.click()}>{reading ? 'Checking backup…' : state.phase === 'previewed' ? 'Choose another file' : 'Choose backup'}</Button><p className="mt-2 text-[11px] text-slate-500">ZIP · up to 10 GB · Older JSON backups up to 500 MB</p>
        <input ref={fileInput} type="file" accept="application/zip,.zip,application/json,.json" aria-label="Choose backup file" disabled={pending} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void onFileChange(file); }} />
      </div>
      {reading && <p role="status" className="mt-3 break-all text-xs text-muted">Checking {state.fileName}…</p>}
      {state.phase === 'previewed' && <div className="mt-4 space-y-4 rounded-lg border border-panel-border bg-background/30 p-4">
        <div><p className="break-all text-sm font-medium text-slate-200">{state.fileName}</p><p className="mt-1 text-xs text-muted">Exported {new Date(state.exportedAt).toLocaleString()} · Archive: {size(state.file.size)}</p></div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{counts.filter(([, count]) => count !== undefined).map(([label, count]) => <div key={label} className="flex flex-col rounded-lg bg-white/[0.025] p-3"><dt className="order-2 mt-0.5 text-[11px] text-muted">{label}</dt><dd className="order-1 text-lg font-semibold text-slate-200 tabular-nums">{count}</dd></div>)}</dl>
        {state.inventory && <div className="space-y-2 text-xs text-muted"><p>Recording files: {size(state.inventory.recordingBytes)}. Desktop layout: {state.inventory.desktop ? 'included' : 'not included'}.</p>{(state.inventory.desktop || state.inventory.bookmarks !== undefined) && <label className="flex items-center gap-2"><input type="checkbox" checked={restoreDesktop} disabled={pending} onChange={(event) => setRestoreDesktop(event.target.checked)} />Restore included desktop layout, tabs and browser bookmarks after reopening</label>}</div>}
        {!state.inventory && <p className="text-xs text-amber-200">Older backup: file-backed recordings, working code and desktop layout are not included. Replacing data removes current recording attachments.</p>}
        <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3"><p className="text-xs font-medium text-amber-200">This will replace your current data</p><p className="mt-1 text-xs leading-relaxed text-amber-200/80">Settings, progress, and attempts will be replaced{counts.filter(([, count], index) => index > 1 && count !== undefined).length ? ', along with the other sections listed above' : ''}. Sections absent from an older backup stay as they are. Imported AI reviews won’t restart automatically.</p></div>
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="danger" onClick={confirmImport} disabled={pending}>{pending ? 'Restoring backup…' : 'Replace data & import'}</Button><Button type="button" size="sm" variant="ghost" disabled={pending} onClick={cancel}>Cancel</Button></div>
      </div>}
      {state.phase === 'error' && <div role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/5 p-4 text-xs text-rose-200"><p className="break-all font-medium">Could not use {state.fileName}</p><ul className="mt-2 list-disc space-y-1 pl-4">{state.errors.slice(0, 5).map((error, index) => <li key={index}>{error}</li>)}</ul>{state.errors.length > 5 && <p className="mt-2 text-rose-200/70">And {state.errors.length - 5} more issues.</p>}<p className="mt-3 text-muted">Choose another backup to try again.</p></div>}
      {result && <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs text-emerald-200">{result}</p>}
    </section>
  </div>;
}
