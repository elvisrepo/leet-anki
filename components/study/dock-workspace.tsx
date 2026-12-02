'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DockviewReact, themeDark, type DockviewReadyEvent, type IDockviewPanelProps, type IDockviewPanelHeaderProps, type DockviewApi } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { parkStudyPanes, pausePaneMedia, setPaneVisibility } from '@/lib/study-dock-host';
import { useStudyDock } from './dock-context';
import { paneId, readStudyLayout, type StudyLayout, type StudyPane, type StudyPaneDirection } from '@/lib/study-dock-layout';
import { studyTopicId } from '@/lib/study';
import { studyMaterials } from '@/lib/study-sequence';
import s from './dock-workspace.module.css';
import { FocusablePaneTab, PaneFocusControls } from '../workspace/pane-focus';
import { BrowserPane, BrowserDockController, useDesktopBrowser } from '../workspace/browser-pane';
import { TerminalPane } from '../workspace/terminal-pane';
import { TerminalSessions } from '../workspace/terminal-sessions';
import { useDesktopTerminal } from '../workspace/terminal-bridge';
import { terminalPaneKind } from '@/lib/terminal-panes';
import { useDockPersistence } from '../workspace/use-dock-persistence';
import { ProjectFilesPane, ProjectFileViewer } from '../workspace/project-files';
import { useDesktopProjectFiles, type ProjectSearchMode } from '../workspace/project-files-bridge';
import { ProjectDiffViewer } from '../workspace/project-changes';
import { ProjectSearchDialog } from '../workspace/project-search';
import { StudyShortcutTips } from './shortcut-tips';

function openProjectTab(dock: NonNullable<ReturnType<typeof useStudyDock>>, pane: Extract<StudyPane, { kind: 'file' | 'diff' }>, reference?: string) {
  const viewer = dock.api.current?.panels.find(panel => ['file', 'diff'].includes((panel.params as StudyPane).kind));
  const files = dock.api.current?.getPanel('files');
  dock.open(pane, viewer || matchMedia('(max-width: 767px)').matches ? 'within' : 'right', viewer?.id ?? reference ?? files?.id);
}

function Pane({ api, params }: IDockviewPanelProps<StudyPane>) {
  const dock = useStudyDock()!, host = useRef<HTMLDivElement>(null);
  const id = paneId(params), { registerSlot, registerGuard } = dock;
  useEffect(() => {
    const element = host.current;
    registerSlot(id, element);
    setPaneVisibility(element, api.isVisible);
    const visibility = api.onDidVisibilityChange(event => { setPaneVisibility(element, event.isVisible); if (!event.isVisible) pausePaneMedia(element); });
    return () => { pausePaneMedia(element); visibility.dispose(); registerSlot(id, null); registerGuard(id, null); };
  }, [id, api, registerSlot, registerGuard]);
  const materialRef = useCallback((handle: { flush(): Promise<boolean> } | null) => registerGuard(id, handle ? () => handle.flush() : null), [id, registerGuard]);
  const unavailable = params.kind === 'block' && !dock.blocks.some(block => block.id === params.blockId);
  return <section ref={host} aria-label={params.kind === 'source' ? 'Study source' : params.kind === 'notebook' ? 'Study block notes' : `Pane: ${dock.title(params)}`} data-study-pane={id} className={s.pane}>
    {params.kind === 'browser' && <BrowserPane />}{(params.kind === 'terminal' || params.kind === 'herdr') && <TerminalPane id={id} />}
    {params.kind === 'files' && <ProjectFilesPane onOpen={(folderId, relativePath) => openProjectTab(dock, { kind: 'file', folderId, relativePath }, id)}
      onDiff={(folderId, { relativePath, mode }) => openProjectTab(dock, { kind: 'diff', folderId, relativePath, mode }, id)} />}
    {params.kind === 'file' && <ProjectFileViewer key={`${id}:${params.focusRequest ?? ''}`} folderId={params.folderId} relativePath={params.relativePath} line={params.line} />}
    {params.kind === 'diff' && <ProjectDiffViewer key={id} folderId={params.folderId} relativePath={params.relativePath} mode={params.mode} />}
    {unavailable && <p className="p-4 text-sm text-muted">This block was removed. You can close this pane.</p>}
    {params.kind === 'material' && dock.renderMaterial(params.resourceId, materialRef)}
    {params.kind === 'cards' && <div className="h-full overflow-y-auto p-4">{dock.renderCards()}</div>}
  </section>;
}
function Tab(props: IDockviewPanelHeaderProps) {
  const dock = useStudyDock()!;
  return <FocusablePaneTab {...props} onClose={() => { void dock.close(props.api.id); }} />;
}
const components = { study: Pane };
const Empty = () => <div className="flex h-full items-center justify-center p-5 text-sm text-muted">No panes open. Choose content above and click Add pane.</div>;
function defaultLayout(api: DockviewApi, sourceTitle: string | null, compact: boolean) {
  parkStudyPanes();
  api.clear();
  if (sourceTitle !== null) api.addPanel({ id: 'source', component: 'study', title: sourceTitle, params: { kind: 'source' }, renderer: 'always' });
  api.addPanel({ id: 'notebook', component: 'study', title: 'Notebook', params: { kind: 'notebook' }, renderer: 'always', position: sourceTitle !== null ? { referencePanel: 'source', direction: compact ? 'within' : 'right' } : undefined });
  if (compact) api.getPanel('source')?.api.setActive();
}
export function StudyDockWorkspace() {
  const dock = useStudyDock()!, latest = useRef(dock), desktopBrowser = useDesktopBrowser(), desktopTerminal = useDesktopTerminal();
  const desktopFiles = useDesktopProjectFiles();
  const [projectSearch, setProjectSearch] = useState<ProjectSearchMode>();
  useEffect(() => {
    if (!desktopFiles) return;
    return window.workspaceProjectFiles?.onShortcut?.(mode => {
      if (!document.querySelector('dialog[open]:not([aria-label="Quick Open"]):not([aria-label="Find in Files"])')) setProjectSearch(mode);
    });
  }, [desktopFiles]);
  useEffect(() => { latest.current = dock; }, [dock]);
  const [focusApi, setFocusApi] = useState<DockviewApi | null>(null);
  const pendingMaterials = useRef(new Map<string, { placement: StudyPaneDirection; referenceId?: string }>());
  const [choice, setChoice] = useState('notebook'), [direction, setDirection] = useState<StudyPaneDirection | null>(null);
  const [names, setNames] = useState<string[]>([]), [selected, setSelected] = useState(''), [layoutName, setLayoutName] = useState(''), [message, setMessage] = useState('');
  const owner = `${dock.ownerId}:${dock.resource.id}`;
  const isTopic = dock.resource.kind === 'topic';
  const sourceTitle = isTopic ? null : dock.resource.title;
  const materials = studyMaterials(dock.resources, studyTopicId(dock.resource)).filter(resource => resource.id !== dock.resource.id);
  const key = `study-dock-layout:${owner}`, namedKey = `study-dock-presets:${owner}`;
  const persistence = useDockPersistence({ key,
    read: value => readStudyLayout(value, owner)?.layout ?? null,
    serialize: layout => ({ version: 1, ownerId: owner, layout }), park: () => parkStudyPanes(), beforeChange: dock.guard, onError: setMessage,
    defaults: (api, compact) => {
      defaultLayout(api, sourceTitle, compact);
      if (isTopic) return;
      // Import old companion/block references once when no movable arrangement exists.
      try {
        const companion = localStorage.getItem(`study-companion:${dock.resource.id}`);
        const material = materials.find(resource => resource.id === companion);
        if (material) api.addPanel({ id: `material:${material.id}`, component: 'study', title: material.title, params: { kind: 'material', resourceId: material.id }, renderer: 'always', position: { referencePanel: 'source', direction: compact ? 'within' : 'below' } });
        const legacy = JSON.parse(localStorage.getItem(`study-block-layout:${dock.ownerId}`) || 'null');
        if (legacy?.blockId && dock.blocks.some(block => block.id === legacy.blockId)) api.addPanel({ id: `block:${legacy.blockId}`, component: 'study', title: dock.title({ kind: 'block', blockId: legacy.blockId }), params: { kind: 'block', blockId: legacy.blockId }, renderer: 'always', position: { referencePanel: 'notebook', direction: compact ? 'within' : 'right' } });
      } catch {}
      if (compact) api.getPanel('source')?.api.setActive();
    },
  });
  useEffect(() => {
    if (focusApi) latest.current.setApi(focusApi);
    return () => { latest.current.setApi(null); };
  }, [focusApi]);
  const onReady = ({ api }: DockviewReadyEvent) => {
    dock.setApi(api); setFocusApi(api); persistence.initialize(api);
    try { const names = JSON.parse(localStorage.getItem(namedKey) || '{}'); if (names && typeof names === 'object' && !Array.isArray(names)) setNames(Object.keys(names)); } catch {}
  };
  useEffect(() => { for (const panel of dock.api.current?.panels ?? []) { const pane = panel.params as StudyPane; const title = dock.title(pane); if (panel.title !== title) panel.api.setTitle(title); } }, [dock]);
  useEffect(() => {
    if (!dock.api.current || !pendingMaterials.current.size) return;
    for (const material of dock.resources) {
      const pending = pendingMaterials.current.get(material.id);
      if (!pending) continue;
      pendingMaterials.current.delete(material.id);
      dock.open({ kind: 'material', resourceId: material.id }, pending.placement, pending.referenceId);
    }
  }, [dock]);
  const placement = direction ?? (persistence.compact ? 'within' : choice === 'files' ? 'left' : 'right');
  const add = () => {
    if (choice === 'new:material') {
      const referenceId = dock.api.current?.activePanel?.id;
      dock.addMaterial(id => { pendingMaterials.current.set(id, { placement, referenceId }); });
      return;
    }
    let pane: StudyPane;
    if (choice === 'new:terminal' || choice === 'new:herdr') pane = { kind: choice.slice(4) as 'terminal' | 'herdr', sessionId: crypto.randomUUID() };
    else if (choice.startsWith('new:')) {
      const block = dock.createBlock(choice.slice(4) as 'text' | 'code' | 'board');
      if (!block) { setMessage('Resolve the notebook draft or save conflict before adding a block.'); return; }
      pane = { kind: 'block', blockId: block.id };
    } else if (choice.startsWith('block:')) pane = { kind: 'block', blockId: choice.slice(6) };
    else if (choice.startsWith('material:')) pane = { kind: 'material', resourceId: choice.slice(9) };
    else pane = { kind: choice as 'source' | 'notebook' | 'cards' | 'browser' | 'files' };
    dock.open(pane, placement);
  };
  const restore = async (value: unknown) => {
    const saved = readStudyLayout(value, owner);
    if (!saved) { setMessage('That layout is invalid or belongs to a different notebook.'); return; }
    if (!await dock.guard() || !dock.api.current) return;
    const previous = dock.api.current.toJSON(); persistence.prepare();
    try { parkStudyPanes(); dock.api.current.fromJSON(saved.layout); setMessage('Layout restored.'); }
    catch { dock.api.current.fromJSON(previous); setMessage('Could not restore that layout. The previous layout has been kept.'); }
  };
  const save = () => {
    if (!dock.api.current) return;
    const name = (layoutName || selected).trim().slice(0, 80); if (!name) { setMessage('Enter a name for this layout first.'); return; }
    try {
      const presets = JSON.parse(localStorage.getItem(namedKey) || '{}');
      const value: StudyLayout = { version: 1, ownerId: owner, layout: dock.api.current.toJSON() };
      localStorage.setItem(namedKey, JSON.stringify({ ...presets, [name]: value })); setNames(Object.keys({ ...presets, [name]: value })); setSelected(name); setMessage(`Saved “${name}”.`);
    } catch { setMessage('Could not save the layout. Device storage may be full.'); }
  };
  return <div className={s.workspace} data-study-docking>
    <div className={s.toolbar}>
      <label className="sr-only" htmlFor="study-add-pane">Pane content</label><select id="study-add-pane" aria-label="Pane content" value={choice} onChange={event => setChoice(event.target.value)}>
        <optgroup label="Workspace">{!isTopic && <option value="source">Current source</option>}<option value="notebook">Notebook</option><option value="cards">Recall cards</option>{desktopFiles && <option value="files">Files</option>}{desktopBrowser && <option value="browser">Browser</option>}{desktopTerminal && <><option value="new:terminal">New terminal</option><option value="new:herdr">Herdr session</option></>}</optgroup>
        <optgroup label="New notebook block"><option value="new:text">New text block</option><option value="new:board">New drawing block</option><option value="new:code">New code block</option></optgroup>
        <optgroup label="Existing notebook blocks">{dock.blocks.map(block => <option key={block.id} value={`block:${block.id}`}>{dock.title({ kind: 'block', blockId: block.id })}</option>)}</optgroup>
        <optgroup label="Study materials"><option value="new:material">Add new material…</option>{materials.map(resource => <option key={resource.id} value={`material:${resource.id}`}>{resource.title}</option>)}</optgroup>
      </select><select aria-label="New pane placement" value={placement} onChange={event => setDirection(event.target.value as StudyPaneDirection)}><option value="left">Split left</option><option value="right">Split right</option><option value="below">Split below</option><option value="within">As a tab</option></select><button onClick={add}>＋ Add pane</button><PaneFocusControls api={focusApi} /><TerminalSessions onOpen={id => { const kind = terminalPaneKind(id); if (kind) dock.open({ kind, sessionId: id.slice(kind.length + 1) }, persistence.compact ? 'within' : 'right'); }} />
      {desktopFiles && <><button type="button" title="Ctrl / ⌘ + P" aria-keyshortcuts="Control+P Meta+P" onClick={() => setProjectSearch('open')}>Quick Open</button><button type="button" title="Ctrl / ⌘ + Shift + F" aria-keyshortcuts="Control+Shift+F Meta+Shift+F" onClick={() => setProjectSearch('search')}>Find in Files</button><StudyShortcutTips /></>}
      <span className={s.spacer} /><select aria-label="Saved study layouts" value={selected} onChange={event => { setSelected(event.target.value); setLayoutName(event.target.value); if (event.target.value) try { void restore(JSON.parse(localStorage.getItem(namedKey) || '{}')[event.target.value]); } catch { setMessage('Could not read saved layouts.'); } }}><option value="">Saved layouts</option>{names.map(name => <option key={name}>{name}</option>)}</select><input aria-label="Layout name" placeholder="Layout name…" maxLength={80} value={layoutName} onChange={event => setLayoutName(event.target.value)} /><button disabled={!layoutName.trim() && !selected} onClick={save}>Save layout</button>
      {selected && <button onClick={() => { try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); delete presets[selected]; localStorage.setItem(namedKey, JSON.stringify(presets)); setNames(Object.keys(presets)); setSelected(''); setLayoutName(''); } catch { setMessage('Could not remove the saved layout.'); } }}>Delete layout</button>}
      <button onClick={() => { void dock.guard().then(ok => { if (ok && dock.api.current) { persistence.prepare(); defaultLayout(dock.api.current, sourceTitle, persistence.compact); setSelected(''); } }); }}>Reset panes</button>
    </div>
    {(message || dock.error) && <p role="status" className="px-3 py-1 text-xs text-amber-200">{dock.error || message}</p>}
    <BrowserDockController api={focusApi} scope={`study:${owner}`} onOpen={() => dock.open({ kind: 'browser' }, persistence.compact ? 'within' : 'right')} onClose={() => { void dock.close('browser'); }} />
    <div className={s.canvas}><DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} theme={themeDark} dndStrategy="pointer" disableFloatingGroups defaultRenderer="always" watermarkComponent={Empty} getTabContextMenuItems={() => []} /></div>
    {projectSearch && <ProjectSearchDialog key={projectSearch} mode={projectSearch} onClose={() => setProjectSearch(undefined)} onFiles={() => dock.open({ kind: 'files' }, persistence.compact ? 'within' : 'left')}
      onOpen={(folderId, relativePath, line) => openProjectTab(dock, { kind: 'file', folderId, relativePath, line, focusRequest: line ? performance.now() : undefined })} />}
    <p className={s.hint}>Drag a tab to split or stack. Double-click a tab to maximize or restore. Closing a pane keeps its content. Layouts are saved on this device.</p>
  </div>;
}
