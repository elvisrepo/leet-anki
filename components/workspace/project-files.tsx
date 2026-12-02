'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github-dark.css';
import { projectFileName } from '@/lib/project-file-path.mjs';
import { terminalRequest, useDesktopTerminal, type TerminalList, type TerminalSession } from './terminal-bridge';
import { projectFileRequest, useDesktopProjectFiles, type ProjectChange, type ProjectEntry, type ProjectFolder, type ProjectListing } from './project-files-bridge';
import { ProjectChangesList } from './project-changes';

type Result<T> = { value: T; error?: never } | { value?: never; error: string };
const button = 'rounded-md border border-panel-border px-2 py-1.5 text-xs text-slate-200 hover:border-accent/60 disabled:opacity-50';
const message = 'px-3 py-2 text-xs text-muted';
const errorMessage = (failure: unknown) => failure instanceof Error ? failure.message : 'Could not read project files.';
const viewKey = (folder: ProjectFolder) => `project-files-view:${folder.id}`;
function savedView(folder: ProjectFolder | null) {
  try { if (folder && localStorage.getItem(viewKey(folder)) === 'Changes') return 'Changes'; } catch {}
  return 'Files';
}

export function ProjectFilesPane({ onOpen, onDiff }: { onOpen: (folderId: string, relativePath: string) => void; onDiff: (folderId: string, change: ProjectChange) => void }) {
  const desktop = useDesktopProjectFiles(), terminal = useDesktopTerminal();
  const [folder, setFolder] = useState<Result<ProjectFolder | null>>();
  const [terminals, setTerminals] = useState<TerminalSession[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState<'Files' | 'Changes'>('Files');

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void projectFileRequest<ProjectFolder | null>({ action: 'current' }).then(
      value => { if (active) { setFolder({ value }); setView(savedView(value)); } },
      failure => { if (active) setFolder({ error: errorMessage(failure) }); },
    );
    return () => { active = false; };
  }, [desktop]);
  const choose = async (terminalId?: string) => {
    setBusy(true);
    setError('');
    try {
      const value = await projectFileRequest<ProjectFolder | null>({ action: 'choose', terminalId });
      if (value) { setFolder({ value }); setView(savedView(value)); setRevision(before => before + 1); }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  };
  const loadTerminals = async () => {
    setError('');
    try { setTerminals((await terminalRequest<TerminalList>({ action: 'list' })).sessions); }
    catch (failure) { setError(errorMessage(failure)); }
  };
  const selectView = (name: 'Files' | 'Changes') => {
    setView(name);
    if (folder?.value) try { localStorage.setItem(viewKey(folder.value), name); } catch {}
  };

  if (!desktop) return <p className={message}>Open LeetAnki Desktop to browse project files.</p>;
  return <div className="flex h-full min-h-0 flex-col" data-project-files>
    <header className="shrink-0 space-y-2 border-b border-panel-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={!folder || busy} onClick={() => void choose()}>{folder?.value ? 'Change folder' : 'Choose folder'}</button>
        {terminal && <button type="button" className={button} disabled={!folder || busy} aria-expanded={terminals !== undefined} onClick={() => terminals ? setTerminals(undefined) : void loadTerminals()}>Use terminal folder</button>}
        {folder?.value && <button type="button" className={button} onClick={() => setRevision(before => before + 1)}>Refresh</button>}
      </div>
      {terminals && (terminals.length > 0 ? <select aria-label="Terminal project folder" className="w-full rounded-md border border-panel-border bg-panel p-1.5 text-xs" value="" disabled={busy} onChange={event => { if (event.target.value) { void choose(event.target.value); setTerminals(undefined); } }}>
        <option value="">Choose a terminal session…</option>
        {terminals.map(session => <option key={session.id} value={session.id}>{session.name} · {session.cwd}</option>)}
      </select> : <p className="text-xs text-muted">Start a terminal to use its project folder.</p>)}
      {folder?.value && <p className="truncate text-xs text-muted" title={folder.value.path}>{folder.value.path}</p>}
      {folder?.value && <div aria-label="Project view" className="flex gap-1">
        {(['Files', 'Changes'] as const).map(name => <button type="button" key={name} aria-pressed={view === name} className="rounded px-2 py-1 text-xs text-muted hover:text-slate-200 aria-pressed:bg-accent/15 aria-pressed:text-accent" onClick={() => selectView(name)}>{name}</button>)}
      </div>}
    </header>
    {(error || folder?.error) && <p role="alert" className="px-3 py-2 text-xs text-amber-200">{error || folder?.error}</p>}
    {folder?.value ? <div className="min-h-0 flex-1 overflow-auto py-2">
      <div hidden={view !== 'Files'}><ProjectDirectory key={folder.value.id} folderId={folder.value.id} relativePath="" revision={revision} onOpen={onOpen} /></div>
      {view === 'Changes' && <ProjectChangesList key={folder.value.id} folderId={folder.value.id} revision={revision} onDiff={onDiff} />}
    </div> : <p className={message}>{folder ? 'Choose a local project folder to browse its files.' : 'Loading project folder…'}</p>}
  </div>;
}

type DirectoryProps = { folderId: string; relativePath: string; revision: number; onOpen: (folderId: string, relativePath: string) => void };
function ProjectDirectory({ folderId, relativePath, revision, onOpen }: DirectoryProps) {
  const [listing, setListing] = useState<Result<ProjectListing>>();
  useEffect(() => {
    let active = true;
    void projectFileRequest<ProjectListing>({ action: 'list', folderId, relativePath }).then(
      value => { if (active) setListing({ value }); },
      failure => { if (active) setListing({ error: errorMessage(failure) }); },
    );
    return () => { active = false; };
  }, [folderId, relativePath, revision]);
  if (!listing) return <p className={message}>Loading files…</p>;
  if (listing.error) return <p role="alert" className="px-3 py-2 text-xs text-amber-200">{listing.error}</p>;
  if (!listing.value?.entries.length) return <p className={message}>No files here.</p>;
  return <>
    <ul aria-label={relativePath || 'Project files'} className="min-w-max px-2">
      {listing.value.entries.map(entry => <ProjectItem key={`${entry.kind}:${entry.name}`} entry={entry} folderId={folderId} relativePath={relativePath ? `${relativePath}/${entry.name}` : entry.name} revision={revision} onOpen={onOpen} />)}
    </ul>
    {listing.value.limited && <p className={message}>Showing up to 2,000 entries in this folder.</p>}
  </>;
}
function ProjectItem({ entry, ...props }: DirectoryProps & { entry: ProjectEntry }) {
  const [expanded, setExpanded] = useState(false);
  const directory = entry.kind === 'directory';
  return <li>
    <button type="button" className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs hover:bg-accent/15 focus-visible:bg-accent/15" aria-expanded={directory ? expanded : undefined} title={props.relativePath} onClick={() => directory ? setExpanded(before => !before) : props.onOpen(props.folderId, props.relativePath)}>
      <span aria-hidden="true" className="w-3 text-muted">{directory ? expanded ? '▾' : '▸' : '·'}</span><span className={directory ? 'font-medium text-slate-200' : 'text-slate-300'}>{entry.name}</span>
    </button>
    {expanded && <ProjectDirectory {...props} />}
  </li>;
}

export function ProjectFileViewer({ folderId, relativePath, line }: { folderId: string; relativePath: string; line?: number }) {
  const desktop = useDesktopProjectFiles();
  const name = projectFileName(relativePath);
  const markdown = /\.(md|markdown|mdx)$/i.test(name);
  const [preview, setPreview] = useState(markdown && !line);
  const [revision, setRevision] = useState(0);
  const [file, setFile] = useState<Result<{ text: string }>>();
  const source = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void projectFileRequest<{ text: string }>({ action: 'read', folderId, relativePath }).then(
      value => { if (active) setFile({ value }); },
      failure => { if (active) setFile({ error: errorMessage(failure) }); },
    );
    return () => { active = false; };
  }, [desktop, folderId, relativePath, revision]);
  const text = file?.value?.text;
  const target = line && text !== undefined ? Math.min(line, text.split('\n').length) : undefined;
  useEffect(() => {
    const node = source.current;
    if (!node || !target || preview) return;
    const frame = requestAnimationFrame(() => {
      const lineHeight = Number.parseFloat(getComputedStyle(node).lineHeight);
      node.scrollTop = Math.max(0, (target - 3) * lineHeight);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, preview, text]);
  const highlighted = useMemo(() => {
    const extension = name.split('.').at(-1)?.toLowerCase();
    const language = /^Dockerfile(?:\.|$)/i.test(name) ? 'dockerfile' : extension;
    if (text === undefined || preview || !language || !hljs.getLanguage(language)) return null;
    try { return hljs.highlight(text, { language, ignoreIllegals: true }).value; }
    catch { return null; }
  }, [name, preview, text]);

  if (!desktop) return <p className={message}>Open LeetAnki Desktop to view this project file.</p>;
  return <div className="flex h-full min-h-0 flex-col" data-project-file={relativePath}>
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-panel-border px-3 py-2">
      <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={relativePath}>{relativePath}</p>
      {target && <span data-project-line={target} className="text-xs text-accent">Line {target}</span>}
      {markdown && <button type="button" className={button} onClick={() => setPreview(before => !before)}>{preview ? 'View source' : 'Preview Markdown'}</button>}
      <button type="button" className={button} onClick={() => setRevision(before => before + 1)}>Reload file</button>
    </header>
    {file?.error ? <p className="px-3 py-2 text-xs text-amber-200" role="alert">{file.error}</p>
      : text === undefined ? <p className={message}>Loading file…</p>
      : preview ? <article className="journal-prose min-w-0 flex-1 overflow-auto break-words p-4 text-sm">
        <Markdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{ img: ({ alt }) => alt ? <span>{alt}</span> : null, a: ({ children }) => <span className="text-accent">{children}</span> }}>{text}</Markdown>
      </article> : <pre ref={source} className="min-w-0 flex-1 overflow-auto p-4 font-mono text-xs leading-6 text-slate-200">
        <span className="block min-w-max" style={target ? { backgroundImage: `linear-gradient(transparent ${target - 1}lh, #8b7cf733 ${target - 1}lh ${target}lh, transparent ${target}lh)` } : undefined}>
          {highlighted === null ? <code>{text}</code> : <code dangerouslySetInnerHTML={{ __html: highlighted }} />}
        </span>
      </pre>}
  </div>;
}
