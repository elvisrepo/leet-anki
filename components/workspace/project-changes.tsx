'use client';
import { useEffect, useMemo, useState } from 'react';
import { projectFileName } from '@/lib/project-file-path.mjs';
import { projectDiffModes, type ProjectDiffMode } from '@/lib/study-dock-layout';
import { projectFileRequest, useDesktopProjectFiles, type ProjectChange, type ProjectChanges } from './project-files-bridge';

const groupLabel: Record<ProjectDiffMode, string> = {
  working: 'Unstaged', staged: 'Staged', untracked: 'Untracked', conflict: 'Conflicts',
};
const statusLabel: Record<string, string> = { A: 'Added', D: 'Deleted', M: 'Modified', T: 'Type changed', U: 'Conflict', '?': 'Untracked' };
type Result<T> = { value: T; error?: never } | { error: string; value?: never };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Could not read Git changes.';
const message = 'px-3 py-3 text-xs text-muted';

export function ProjectChangesList({ folderId, revision, onDiff }: { folderId: string; revision: number; onDiff: (folderId: string, change: ProjectChange) => void }) {
  const [changes, setChanges] = useState<Result<ProjectChanges | null>>();
  useEffect(() => {
    let active = true;
    const load = () => {
      void projectFileRequest<ProjectChanges | null>({ action: 'changes', folderId }).then(
        value => { if (active) setChanges({ value }); },
        failure => { if (active) setChanges({ error: errorMessage(failure) }); },
      );
    };
    load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [folderId, revision]);

  if (!changes) return <p className={message}>Checking Git changes…</p>;
  if (changes.error) return <p className={message} role="alert">{changes.error}</p>;
  if (!changes.value) return <p className={message}>This folder is outside a Git repository.</p>;
  const { entries, limited } = changes.value;
  if (!entries.length) return <p className={message}>No changes in this folder.</p>;
  return <div data-project-changes className="space-y-3 px-2 pb-2">
    {projectDiffModes.map(mode => {
      const group = entries.filter(entry => entry.mode === mode);
      if (!group.length) return null;
      return <section key={mode} aria-label={groupLabel[mode]}>
        <h3 className="flex justify-between px-2 py-1 text-xs font-semibold text-slate-300"><span>{groupLabel[mode]}</span><span className="text-muted">{group.length}</span></h3>
        <ul>{group.map(change => {
          const name = projectFileName(change.relativePath);
          const parent = change.relativePath.slice(0, -name.length).replace(/\/$/, '');
          const color = change.status === 'D' ? 'text-rose-300' : change.status === 'A' || change.status === '?' ? 'text-emerald-300' : 'text-amber-200';
          return <li key={change.relativePath}>
            <button type="button" title={change.relativePath} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent/15 focus-visible:bg-accent/15" onClick={() => onDiff(folderId, change)}>
              <span className={`w-3 shrink-0 font-mono font-semibold ${color}`} aria-label={statusLabel[change.status]}>{change.status}</span>
              <span className="min-w-0 truncate text-slate-200">{name}</span>
              {parent && <span className="min-w-0 truncate text-muted">{parent}</span>}
            </button>
          </li>;
        })}</ul>
      </section>;
    })}
    {limited && <p className={message}>Showing up to 1,000 changes.</p>}
  </div>;
}

type DiffLine = { kind: 'add' | 'remove' | 'context' | 'header'; text: string; oldLine?: number; newLine?: number };
const MAX_LINES = 5000;
function diffLines(patch: string) {
  const lines: DiffLine[] = [];
  let inHunk = false, oldLine = 0, newLine = 0;
  for (const text of patch.replace(/\n$/, '').split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { inHunk = true; oldLine = Number(hunk[1]); newLine = Number(hunk[2]); lines.push({ kind: 'header', text }); }
    else if (inHunk && text.startsWith('+')) lines.push({ kind: 'add', text, newLine: newLine++ });
    else if (inHunk && text.startsWith('-')) lines.push({ kind: 'remove', text, oldLine: oldLine++ });
    else if (inHunk && text.startsWith(' ')) lines.push({ kind: 'context', text, oldLine: oldLine++, newLine: newLine++ });
    else if (!/^(?:diff --git |index |--- |\+\+\+ )/.test(text)) lines.push({ kind: 'header', text });
    if (lines.length > MAX_LINES) break;
  }
  return lines;
}

export function ProjectDiffViewer({ folderId, relativePath, mode }: { folderId: string; relativePath: string; mode: ProjectDiffMode }) {
  const desktop = useDesktopProjectFiles();
  const [diff, setDiff] = useState<Result<string>>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void projectFileRequest<string>({ action: 'diff', folderId, relativePath, mode }).then(
      value => { if (active) setDiff({ value }); },
      failure => { if (active) setDiff({ error: errorMessage(failure) }); },
    );
    return () => { active = false; };
  }, [desktop, folderId, relativePath, mode, revision]);
  const lines = useMemo(() => diff?.value ? diffLines(diff.value) : [], [diff]);
  if (!desktop) return <p className={message}>Open LeetAnki Desktop to view this diff.</p>;
  return <div data-project-diff={relativePath} className="flex h-full min-h-0 flex-col">
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-panel-border px-3 py-2">
      <p className="min-w-0 flex-1 truncate text-xs text-slate-200" title={relativePath}>{relativePath} <span className="text-muted">· {groupLabel[mode]}</span></p>
      <button type="button" className="rounded-md border border-panel-border px-2 py-1.5 text-xs text-slate-200 hover:border-accent/60" onClick={() => setRevision(before => before + 1)}>Reload diff</button>
    </header>
    {diff?.error ? <p role="alert" className={message}>{diff.error}</p>
      : lines.length > 0 ? <div aria-label="Git diff" className="min-h-0 flex-1 overflow-auto font-mono text-xs leading-5">
        <div>
          {lines.slice(0, MAX_LINES).map((line, index) => <div key={index} data-diff-line={line.kind} className={`flex ${line.kind === 'add' ? 'bg-emerald-900/45 text-emerald-100' : line.kind === 'remove' ? 'bg-rose-950/70 text-rose-100' : line.kind === 'header' ? 'bg-accent/10 text-muted' : 'text-slate-200'}`}>
            <span aria-hidden="true" className="w-11 shrink-0 select-none border-r border-white/5 px-1.5 text-right text-muted">{line.oldLine}</span>
            <span aria-hidden="true" className="w-11 shrink-0 select-none border-r border-white/5 px-1.5 text-right text-muted">{line.newLine}</span>
            <code className="min-w-0 whitespace-pre-wrap px-2 [overflow-wrap:anywhere]">{line.text}</code>
          </div>)}
        </div>
        {lines.length > MAX_LINES && <p className={message}>Showing the first 5,000 lines.</p>}
      </div> : <p className={message}>{diff ? 'No line changes in this file.' : 'Loading diff…'}</p>}
  </div>;
}
