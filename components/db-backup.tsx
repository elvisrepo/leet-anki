'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createDatabaseBackup, restoreDatabaseBackup } from '@/app/actions';
import { Button } from '@/components/ui';
import { notifyKnowledgeChanged } from './knowledge-context';
import type { BackupFile } from '@/lib/db-backup';

function formatBytes(bytes: number) { return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
function formatDate(iso: string, timezone: string) { return new Date(iso).toLocaleString('en-GB', { timeZone: timezone, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }

export function DbBackup({ backups, retention = 14, timezone = 'UTC' }: { backups: BackupFile[]; retention?: number; timezone?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [operation, setOperation] = useState<'create' | 'restore' | null>(null);
  const [candidate, setCandidate] = useState<BackupFile | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!candidate) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog.current?.showModal(); document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, [candidate]);

  function backupNow() {
    setMessage(null); setOperation('create');
    startTransition(async () => {
      try {
        const result = await createDatabaseBackup();
        if (result.ok) { setMessage({ kind: 'ok', text: `Snapshot created (${formatBytes(result.bytes)}). You can download it below.` }); router.refresh(); }
        else setMessage({ kind: 'error', text: result.error });
      } catch { setMessage({ kind: 'error', text: 'Could not create the snapshot. Please try again.' }); }
      finally { setOperation(null); }
    });
  }
  function restore() {
    if (!candidate || pending) return;
    const selected = candidate;
    setMessage(null); setOperation('restore');
    startTransition(async () => {
      try {
        const result = await restoreDatabaseBackup(selected.name);
        if (result.ok) { setMessage({ kind: 'ok', text: `Database restored to ${formatDate(selected.createdAt, timezone)}.` }); notifyKnowledgeChanged(); router.refresh(); }
        else setMessage({ kind: 'error', text: result.error });
      } catch { setMessage({ kind: 'error', text: 'Could not restore the database. Please try again.' }); }
      finally { setOperation(null); setCandidate(null); }
    });
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-md"><p className="text-xs leading-relaxed text-muted">A database-only snapshot saved on this server. It includes notes, sketches, and AI reviews. Uploaded PDFs and recordings need a separate copy.</p><p className="mt-2 text-xs text-muted">Use the portable ZIP backup above to include your PDFs.</p></div><Button type="button" size="sm" variant="secondary" onClick={backupNow} disabled={pending}>{pending && operation === 'create' ? 'Creating snapshot…' : 'Create snapshot'}</Button></div>
    {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-3 text-xs ${message.kind === 'ok' ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-200' : 'border-rose-500/30 bg-rose-500/5 text-rose-200'}`}>{message.text}</p>}
    {backups.length === 0 ? <div className="rounded-lg border border-dashed border-panel-border px-4 py-8 text-center"><p className="text-sm text-slate-300">No snapshots yet</p><p className="mt-1 text-xs text-muted">Create one before making a major change.</p></div> : <ul className="divide-y divide-panel-border rounded-lg border border-panel-border">{(expanded ? backups : backups.slice(0, 5)).map((file, index) => <li key={file.name} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1 basis-48"><p className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-200"><time dateTime={file.createdAt}>{formatDate(file.createdAt, timezone)}</time>{index === 0 && <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">Latest</span>}<span className="font-normal text-muted">{formatBytes(file.bytes)}</span></p><p className="mt-1.5 truncate font-mono text-[10px] text-slate-500" title={file.name}>{file.name}</p></div><div className="flex shrink-0 items-center gap-2"><a href={`/api/backup/${file.name}`} download aria-label={`Download snapshot from ${formatDate(file.createdAt, timezone)}`} className="rounded-md px-2 py-1.5 text-xs text-slate-300 outline-none hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-accent">Download</a><button type="button" onClick={() => setCandidate(file)} aria-label={`Restore snapshot from ${formatDate(file.createdAt, timezone)}`} disabled={pending} className="cursor-pointer rounded-md border border-rose-400/20 px-2 py-1.5 text-xs text-rose-300 outline-none hover:border-rose-400/60 hover:bg-rose-400/5 focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-40">Restore…</button></div></li>)}</ul>}
    {backups.length > 5 && <button type="button" className="cursor-pointer text-xs text-accent hover:underline" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer snapshots' : `Show all ${backups.length} snapshots`}</button>}
    <details className="text-xs text-muted"><summary className="cursor-pointer py-1 underline-offset-4 hover:text-slate-200">Storage & recovery details</summary><div className="mt-2 space-y-2 leading-relaxed"><p>Times shown in {timezone}. {Number.isFinite(retention) && retention > 0 ? `The newest ${retention} snapshots are kept.` : 'Retention follows the server configuration.'} Snapshots are stored in the configured backup folder on this machine.</p><p>Recovery requires Docker and the database container. Restore replaces the database in a transaction; an invalid dump leaves it unchanged. Restored AI jobs are marked interrupted.</p></div></details>
    {candidate && <dialog ref={dialog} aria-labelledby="restore-snapshot-title" onCancel={(event) => { if (pending) event.preventDefault(); else setCandidate(null); }} onClick={(event) => { if (!pending && event.target === event.currentTarget) setCandidate(null); }} className="fixed inset-0 m-auto w-[min(480px,calc(100vw-2rem))] max-w-none rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/75"><div className="space-y-4 p-6"><h3 id="restore-snapshot-title" className="text-lg font-semibold text-white">Restore this snapshot?</h3><div className="rounded-lg border border-panel-border bg-background/50 p-3"><p className="text-sm">{formatDate(candidate.createdAt, timezone)} · {formatBytes(candidate.bytes)}</p><p className="mt-1 break-all font-mono text-[10px] text-muted">{candidate.name}</p></div><p className="text-sm leading-relaxed text-muted">This replaces all database content, including your settings, progress, attempts, notes, journals, and AI feedback.</p><p className="text-xs leading-relaxed text-amber-200">Uploaded PDFs and recording files aren’t restored by this snapshot. Pending AI reviews won’t restart automatically.</p><div className="flex justify-end gap-2 pt-1"><Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => setCandidate(null)}>Cancel</Button><Button type="button" size="sm" variant="danger" disabled={pending} onClick={restore}>{pending ? 'Restoring…' : 'Restore database'}</Button></div></div></dialog>}
  </div>;
}
