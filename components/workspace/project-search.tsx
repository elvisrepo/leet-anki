'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { projectFileName } from '@/lib/project-file-path.mjs';
import { projectFileRequest, type ProjectFolder, type ProjectPaths, type ProjectSearch, type ProjectSearchMode } from './project-files-bridge';

const row = 'block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent/15 aria-current:bg-accent/15';
const message = 'p-3 text-sm text-muted';

export function ProjectSearchDialog({ mode, onClose, onFiles, onOpen }: {
  mode: ProjectSearchMode; onClose: () => void; onFiles: () => void; onOpen: (folderId: string, path: string, line?: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [folder, setFolder] = useState<ProjectFolder | null>();
  const [paths, setPaths] = useState<ProjectPaths>();
  const [search, setSearch] = useState<ProjectSearch>();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opening = mode === 'open';

  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.showModal();
    field.current?.focus();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const folder = await projectFileRequest<ProjectFolder | null>({ action: 'current' });
        if (!active) return;
        setFolder(folder);
        if (folder && opening) {
          const paths = await projectFileRequest<ProjectPaths>({ action: 'paths', folderId: folder.id });
          if (active) setPaths(paths);
        }
      } catch (error) { if (active) setError((error as Error).message); }
    })();
    return () => { active = false; };
  }, [opening]);

  const location = /^(.*?):([1-9]\d*)$/.exec(query.trim());
  const line = location && Number.isSafeInteger(Number(location[2])) ? Number(location[2]) : undefined;
  const name = (location?.[1] ?? query).trim().toLowerCase();
  const matches = useMemo(() => {
    const ranked = (paths?.paths ?? []).flatMap(path => {
      const base = projectFileName(path).toLowerCase(), lower = path.toLowerCase();
      const rank = !name || base.startsWith(name) ? 0 : base.includes(name) ? 1 : lower.includes(name) ? 2 : -1;
      return rank >= 0 ? [{ path, rank }] : [];
    });
    return ranked.sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path)).slice(0, 100);
  }, [name, paths]);
  const select = (path: string, target?: number) => {
    if (!folder) return;
    onClose();
    onOpen(folder.id, path, target);
  };
  const runSearch = async () => {
    if (!folder || !query.trim() || busy) return;
    setBusy(true);
    setSearch(undefined);
    setError('');
    try { setSearch(await projectFileRequest<ProjectSearch>({ action: 'search', folderId: folder.id, query: query.trim() })); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  };
  const title = opening ? 'Quick Open' : 'Find in Files';

  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="fixed top-[12vh] mx-auto max-h-[75vh] w-[min(720px,94vw)] overflow-hidden rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/65">
    <div className="flex max-h-[75vh] flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-panel-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <button type="button" aria-label="Close project search" className="text-muted hover:text-white" onClick={onClose}>✕</button>
      </header>
      <form className="flex gap-2 border-b border-panel-border p-3" onSubmit={event => {
        event.preventDefault();
        if (opening && matches[active]) select(matches[active].path, line);
        else if (!opening) void runSearch();
      }}>
        <input ref={field} aria-label={opening ? 'Project file name' : 'Search project text'} value={query} maxLength={200}
          placeholder={opening ? 'File name or path, with optional :line' : 'Word or phrase'}
          className="min-w-0 flex-1 rounded-md border border-panel-border bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
          onChange={event => { setQuery(event.target.value); setActive(0); setSearch(undefined); }}
          onKeyDown={event => {
            if (!opening || !matches.length || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            const next = Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
            setActive(next);
            requestAnimationFrame(() => dialog.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }));
          }}
          readOnly={!opening && busy} />
        {!opening && <button type="submit" disabled={!folder || !query.trim() || busy} className="rounded-md bg-accent/20 px-3 text-xs font-medium text-accent disabled:opacity-50">Search</button>}
      </form>
      <div className="min-h-0 overflow-auto p-2">
        {error ? <p role="alert" className={message}>{error}</p>
          : folder === null ? <div className={message}>Choose a project folder in the Files pane. <button className="text-accent underline" onClick={() => { onClose(); onFiles(); }}>Open Files</button></div>
          : opening ? paths ? <>
            {matches.length ? <ul aria-label="Matching files">{matches.map(({ path }, index) => <li key={path}>
              <button type="button" className={row} aria-current={active === index} onClick={() => select(path, line)}>
                <span className="break-all">{projectFileName(path)}</span><span className="ml-2 break-all text-xs text-muted">{path}</span>
              </button>
            </li>)}</ul> : <p className={message}>No matching files.</p>}
            {paths.limited && <p className={message}>Search covers a limited set of project paths.</p>}
          </> : <p className={message}>Loading project paths…</p>
          : busy ? <p role="status" className={message}>Searching project files…</p>
          : search ? <>
            {search.results.length ? <ul aria-label="Search results">{search.results.map(({ relativePath, line, text }) => <li key={`${relativePath}:${line}`}>
              <button type="button" className={row} onClick={() => select(relativePath, line)}>
                <span className="break-all text-xs text-accent">{relativePath}:{line}</span><span className="block whitespace-pre-wrap break-words font-mono text-xs text-slate-200">{text}</span>
              </button>
            </li>)}</ul> : <p className={message}>No matching text.</p>}
            {search.limited && <p className={message}>Search reached its preview limit. Try a more specific phrase.</p>}
          </> : null}
      </div>
    </div>
  </dialog>;
}
