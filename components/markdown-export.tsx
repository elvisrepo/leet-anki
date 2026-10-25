'use client';

import { useState } from 'react';

export function MarkdownExportButton({ kind, id, disabled, beforeExport, label = 'Export Markdown' }: {
  kind?: 'note' | 'journal'; id?: string; disabled?: boolean; beforeExport?: () => Promise<boolean>; label?: string;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function download() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (beforeExport && !await beforeExport()) throw new Error('Save this document or resolve its draft before exporting.');
      const query = new URLSearchParams(); if (kind) query.set('kind', kind); if (id) query.set('id', id);
      const response = await fetch(`/api/export/markdown?${query}`, { cache: 'no-store' });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error || 'Could not export. Please try again.'); }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || 'markdown-export.zip';
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not download the export. Please try again.'); }
    finally { setBusy(false); }
  }
  return <span className="inline-flex max-w-full flex-wrap items-center gap-2">
    <button type="button" disabled={disabled || busy} onClick={() => void download()} className="rounded-lg border border-panel-border px-2.5 py-1.5 text-xs text-accent hover:bg-accent/10 disabled:opacity-50">{busy ? 'Preparing ZIP…' : label}</button>
    {error && <span role="alert" className="max-w-sm text-xs text-rose-300">{error}</span>}
  </span>;
}

export function MarkdownExportSettings() {
  const [kind, setKind] = useState<'all' | 'note' | 'journal'>('all');
  return <section aria-labelledby="markdown-export-title" className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6">
    <h3 id="markdown-export-title" className="text-sm font-semibold text-white">Export as Markdown</h3>
    <p className="mt-1.5 text-xs leading-relaxed text-muted">Take your notes into Obsidian or another Markdown editor. The ZIP includes images and editable Excalidraw drawings with their embedded images.</p>
    <div className="mt-4 flex flex-wrap items-center gap-3"><label htmlFor="markdown-export-scope" className="text-xs text-muted">Include</label><select id="markdown-export-scope" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className="rounded-lg border border-panel-border bg-background px-3 py-2 text-xs"><option value="all">Notes and journals</option><option value="note">Notes only</option><option value="journal">Journals only</option></select><MarkdownExportButton key={kind} kind={kind === 'all' ? undefined : kind} label="Download Markdown ZIP" /></div>
    <p className="mt-3 text-[11px] leading-relaxed text-muted">Saved documents only · Trash excluded · Up to 500 MB. External videos and images remain links. For restoring the app, use a full backup below.</p>
  </section>;
}
