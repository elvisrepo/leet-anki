'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { projectFileName } from '@/lib/project-file-path.mjs';
import { projectDiffModes, type ProjectDiffMode } from '@/lib/study-dock-layout';
import { projectFileRequest, useDesktopProjectFiles, type ProjectChange, type ProjectChanges } from './project-files-bridge';
import { ProjectCommitGraph } from './project-history';

const groupLabel: Record<ProjectDiffMode, string> = {
  working: 'Unstaged', staged: 'Staged', untracked: 'Untracked', conflict: 'Conflicts',
};
const statusLabel: Record<string, string> = { A: 'Added', D: 'Deleted', M: 'Modified', T: 'Type changed', U: 'Conflict', '?': 'Untracked' };
type Result<T> = { value: T; error?: never } | { error: string; value?: never };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Could not read Git changes.';
const message = 'px-3 py-3 text-xs text-muted';

function watchVisible(element: () => HTMLElement | null, refresh: () => Promise<void>) {
  let stopped = false, timer: ReturnType<typeof setTimeout>, loading = false;
  const run = async (initial = false) => {
    if (stopped || loading) return;
    clearTimeout(timer);
    if (initial || !document.hidden && element()?.checkVisibility() && !element()?.closest('[hidden], [inert]')) {
      loading = true;
      await refresh();
      loading = false;
    }
    if (!stopped) timer = setTimeout(() => void run(), 2500);
  };
  const focus = () => { void run(); };
  void run(true);
  window.addEventListener('focus', focus);
  return () => { stopped = true; clearTimeout(timer); window.removeEventListener('focus', focus); };
}

export function ProjectChangesList({ folderId, revision, onDiff }: { folderId: string; revision: number; onDiff: (folderId: string, change: ProjectChange) => void }) {
  const [changes, setChanges] = useState<Result<ProjectChanges | null>>();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const stop = watchVisible(() => host.current, () =>
      projectFileRequest<ProjectChanges | null>({ action: 'changes', folderId }).then(
        value => { if (active) setChanges({ value }); },
        failure => { if (active) setChanges({ error: errorMessage(failure) }); },
      ));
    return () => { active = false; stop(); };
  }, [folderId, revision]);

  const { entries = [], limited = false } = changes?.value ?? {};
  return <div ref={host} data-project-changes={changes?.value ? '' : undefined} className="space-y-3 px-2 pb-2">
    {!changes ? <p className={message}>Checking Git changes…</p> : changes.error ? <p className={message} role="alert">{changes.error}</p>
      : !changes.value ? <p className={message}>This folder is outside a Git repository.</p> : !entries.length ? <p className={message}>No changes in this folder.</p> : null}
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
    {changes?.value && <ProjectCommitGraph folderId={folderId} revision={revision} />}
  </div>;
}

type DiffLine = { kind: 'add' | 'remove' | 'context' | 'header'; text: string; oldLine?: number; newLine?: number; hunk?: boolean };
const MAX_LINES = 5000;
function diffLines(patch: string) {
  const lines: DiffLine[] = [];
  let inHunk = false, oldLine = 0, newLine = 0;
  for (const text of patch.replace(/\n$/, '').split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { inHunk = true; oldLine = Number(hunk[1]); newLine = Number(hunk[2]); lines.push({ kind: 'header', text, hunk: true }); }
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
  const host = useRef<HTMLDivElement>(null), scroll = useRef<HTMLDivElement>(null), jumpTarget = useRef<HTMLElement | null>(null);
  const patch = useRef<string | undefined>(undefined);
  const scrollAnchor = useRef<{ key?: string; offset: number; top: number } | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    const stop = watchVisible(() => host.current, () =>
      projectFileRequest<string>({ action: 'diff', folderId, relativePath, mode }).then(
        value => {
          if (!active || patch.current === value) return;
          const node = scroll.current;
          const top = node?.scrollTop ?? 0;
          const row = top > 0 && node ? [...node.querySelectorAll<HTMLElement>('[data-diff-anchor]')].find(row => row.offsetTop + row.offsetHeight > top) : undefined;
          scrollAnchor.current = { key: row?.dataset.diffAnchor, offset: row ? top - row.offsetTop : 0, top };
          patch.current = value;
          setDiff({ value });
        },
        failure => { if (active) { patch.current = undefined; setDiff({ error: errorMessage(failure) }); } },
      ));
    return () => { active = false; stop(); };
  }, [desktop, folderId, relativePath, mode, revision]);
  const lines = useMemo(() => diff?.value ? diffLines(diff.value) : [], [diff]);
  useLayoutEffect(() => {
    const node = scroll.current, anchor = scrollAnchor.current;
    if (!node || !anchor) return;
    scrollAnchor.current = null;
    const row = anchor.key ? node.querySelector<HTMLElement>(`[data-diff-anchor="${anchor.key}"]`) : null;
    node.scrollTop = row ? row.offsetTop + anchor.offset : anchor.top;
  }, [lines]);
  const hunkCount = lines.slice(0, MAX_LINES).filter(line => line.hunk).length;
  const jump = (direction: 1 | -1) => {
    const view = scroll.current;
    if (!view) return;
    const hunks = [...view.querySelectorAll<HTMLElement>('[data-diff-hunk]')];
    if (!hunks.length) return;
    const current = jumpTarget.current ? hunks.indexOf(jumpTarget.current) : -1;
    const next = hunks[current < 0 ? direction > 0 ? 0 : hunks.length - 1 : (current + direction + hunks.length) % hunks.length];
    jumpTarget.current = next;
    next.focus({ preventScroll: true });
    view.scrollTop = next.offsetTop;
  };
  if (!desktop) return <p className={message}>Open LeetAnki Desktop to view this diff.</p>;
  return <div ref={host} data-project-diff={relativePath} className="flex h-full min-h-0 flex-col">
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-panel-border px-3 py-2">
      <p className="min-w-0 flex-1 truncate text-xs text-slate-200" title={relativePath}>{relativePath} <span className="text-muted">· {groupLabel[mode]}</span></p>
      <button type="button" aria-label="Previous change" title="Previous change" disabled={!hunkCount} className="px-1 text-sm text-muted hover:text-white disabled:opacity-40" onClick={() => jump(-1)}>↑</button>
      <button type="button" aria-label="Next change" title="Next change" disabled={!hunkCount} className="px-1 text-sm text-muted hover:text-white disabled:opacity-40" onClick={() => jump(1)}>↓</button>
      <button type="button" className="rounded-md border border-panel-border px-2 py-1.5 text-xs text-slate-200 hover:border-accent/60" onClick={() => setRevision(before => before + 1)}>Reload diff</button>
    </header>
    {diff?.error ? <p role="alert" className={message}>{diff.error}</p>
      : lines.length > 0 ? <div ref={scroll} aria-label="Git diff" className="relative min-h-0 flex-1 overflow-auto font-mono text-xs leading-5">
        <div>
          {lines.slice(0, MAX_LINES).map((line, index) => <div key={index} data-diff-line={line.kind} data-diff-anchor={line.oldLine !== undefined ? `old-${line.oldLine}` : line.newLine !== undefined ? `new-${line.newLine}` : undefined} data-diff-hunk={line.hunk ? '' : undefined} tabIndex={line.hunk ? -1 : undefined} className={`flex focus:bg-accent/25 ${line.kind === 'add' ? 'bg-emerald-900/45 text-emerald-100' : line.kind === 'remove' ? 'bg-rose-950/70 text-rose-100' : line.kind === 'header' ? 'bg-accent/10 text-muted' : 'text-slate-200'}`}>
            <span aria-hidden="true" className="w-11 shrink-0 select-none border-r border-white/5 px-1.5 text-right text-muted">{line.oldLine}</span>
            <span aria-hidden="true" className="w-11 shrink-0 select-none border-r border-white/5 px-1.5 text-right text-muted">{line.newLine}</span>
            <code className="min-w-0 whitespace-pre-wrap px-2 [overflow-wrap:anywhere]">{line.text}</code>
          </div>)}
        </div>
        {lines.length > MAX_LINES && <p className={message}>Showing the first 5,000 lines.</p>}
      </div> : <p className={message}>{diff ? 'No line changes in this file.' : 'Loading diff…'}</p>}
  </div>;
}
