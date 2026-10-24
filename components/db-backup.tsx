'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createDatabaseBackup, restoreDatabaseBackup } from '@/app/actions';
import { Button } from '@/components/ui';
import type { BackupFile } from '@/lib/db-backup';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DbBackup({ backups }: { backups: BackupFile[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [restoring, setRestoring] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  function backupNow() {
    setMessage(null);
    startTransition(async () => {
      const result = await createDatabaseBackup();
      if (result.ok) {
        setMessage({ kind: 'ok', text: `Saved ${result.name} (${formatBytes(result.bytes)}).` });
        router.refresh();
      } else {
        setMessage({ kind: 'error', text: result.error });
      }
    });
  }

  function restore(name: string) {
    const confirmed = window.confirm(
      `Restore ${name}?\n\nThis replaces the entire database: problems, progress, attempts, design boards and journal entries.`,
    );
    if (!confirmed) return;
    setMessage(null);
    setRestoring(name);
    startTransition(async () => {
      const result = await restoreDatabaseBackup(name);
      setRestoring(null);
      if (result.ok) {
        setMessage({ kind: 'ok', text: `Database restored from ${name}.` });
        router.refresh();
      } else {
        setMessage({ kind: 'error', text: result.error });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="secondary" onClick={backupNow} disabled={pending}>
          {pending && !restoring ? 'Backing up…' : 'Create backup'}
        </Button>
        <span className="text-xs text-muted">
          Postgres dump (journal images and attempt sketches included; uploaded PDF files are separate—use JSON export to include them), saved to{' '}
          <code className="rounded bg-white/5 px-1 py-0.5">backups/</code> on this machine. The newest
          14 are kept.
        </span>
      </div>

      {message && (
        <p
          className={
            message.kind === 'ok'
              ? 'rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300'
              : 'rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300'
          }
        >
          {message.text}
        </p>
      )}

      {backups.length === 0 ? (
        <p className="text-xs text-muted">No backups yet.</p>
      ) : (
        <ul className="divide-y divide-panel-border rounded-lg border border-panel-border">
          {backups.map((file) => (
            <li key={file.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate font-mono text-xs text-slate-200">{file.name}</div>
                <div className="text-[11px] text-muted">
                  {formatDate(file.createdAt)} · {formatBytes(file.bytes)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a href={`/api/backup/${file.name}`} download>
                  <Button type="button" size="sm" variant="ghost">
                    Download
                  </Button>
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  onClick={() => restore(file.name)}
                  disabled={pending}
                >
                  {restoring === file.name ? 'Restoring…' : 'Restore'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-muted">
        Restore runs in a single transaction: if the file is invalid, the database is left unchanged.
        Requires Docker with the database container running.
      </p>
    </div>
  );
}
