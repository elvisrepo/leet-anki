'use client';
import { useEffect, useState } from 'react';
import { projectFileRequest, type ProjectCommit, type ProjectGraphRow } from './project-files-bridge';

const message = 'px-2 py-2 text-xs text-muted';

export function ProjectCommitGraph({ folderId, revision }: { folderId: string; revision: number }) {
  const [expanded, setExpanded] = useState(false);
  const [rows, setRows] = useState<ProjectGraphRow[]>();
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<ProjectCommit>();
  const [details, setDetails] = useState<{ hash: string; files?: { status: string; relativePath: string }[]; error?: string }>();
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    void projectFileRequest<ProjectGraphRow[] | null>({ action: 'history', folderId }).then(
      value => { if (active) { setRows(value ?? []); setNotice(value ? '' : 'This folder is outside a Git repository.'); } },
      error => { if (active) setNotice((error as Error).message); },
    );
    return () => { active = false; };
  }, [expanded, folderId, revision]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    const { hash } = selected;
    void projectFileRequest<{ status: string; relativePath: string }[]>({ action: 'commit-files', folderId, hash }).then(
      files => { if (active) setDetails({ hash, files }); },
      error => { if (active) setDetails({ hash, error: (error as Error).message }); },
    );
    return () => { active = false; };
  }, [folderId, selected]);
  const lanes = Math.min(36, Math.max(2, ...(rows ?? []).map(row => row.graph.length)));
  return <details className="border-t border-panel-border pt-2" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className="cursor-pointer rounded px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-accent/15">Commit graph</summary>
    {expanded && <div className="space-y-2 py-1" data-project-commit-graph>
      {notice ? <p className={message} role="status">{notice}</p> : !rows ? <p className={message}>Loading commits…</p>
        : !rows.length ? <p className={message}>No commits yet.</p> : <div className="max-h-64 overflow-auto rounded border border-panel-border" aria-label="Recent commits">
          {rows.map(({ graph, commit }, index) => <div key={commit?.hash ?? index} className="flex h-6 items-center gap-2 px-2">
            <span aria-hidden="true" className="shrink-0 overflow-hidden whitespace-pre font-mono text-xs leading-6 text-accent" style={{ width: `${lanes}ch` }}>{graph.replaceAll('*', '●').replaceAll('|', '│')}</span>
            {commit && <button type="button" data-project-commit={commit.hash} className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs text-slate-200 hover:bg-accent/15 aria-pressed:bg-accent/15"
              aria-pressed={selected?.hash === commit.hash} title={`${commit.subject} · ${commit.author} · ${commit.hash.slice(0, 8)}`} onClick={() => setSelected(commit)}>
              <span className="min-w-0 flex-1 truncate">{commit.subject || '(No commit message)'}</span>
              {commit.refs && <span className="max-w-[40%] truncate rounded bg-accent/15 px-1 text-accent">{commit.refs}</span>}
            </button>}
          </div>)}
        </div>}
      {selected && <section aria-label="Selected commit" className="space-y-1 rounded border border-panel-border px-2 py-2 text-xs">
        <p className="break-words font-semibold text-slate-200">{selected.subject}</p>
        <p className="break-words text-muted">{selected.author} · {selected.date.slice(0, 10)} · <code title={selected.hash}>{selected.hash.slice(0, 8)}</code></p>
        {details?.hash !== selected.hash ? <p className="text-muted">Loading changed files…</p> : details.error ? <p role="alert" className="text-muted">{details.error}</p>
          : details.files?.length ? <ul aria-label="Files changed in commit" className="max-h-40 overflow-auto pt-1">{details.files.map(file => <li key={file.relativePath} className="flex gap-2 break-all py-0.5">
            <span className="font-mono text-accent">{file.status}</span><span>{file.relativePath}</span>
          </li>)}</ul> : <p className="text-muted">No files changed in this folder.</p>}
      </section>}
    </div>}
  </details>;
}
