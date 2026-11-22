'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { DockviewReact, themeDark, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps, type IDockviewPanelHeaderProps } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { parkWorkspacePanes, useWorkspaceDock } from './dock-context';
import s from '../study/dock-workspace.module.css';
import { FocusablePaneTab, PaneFocusControls } from './pane-focus';
import { BrowserPane, BrowserDockController, useDesktopBrowser } from './browser-pane';
import { useDockPersistence } from './use-dock-persistence';
import { TerminalPane } from './terminal-pane';
import { TerminalSessions } from './terminal-sessions';
import { useDesktopTerminal } from './terminal-bridge';
import { terminalPaneKind, terminalPaneTitle } from '@/lib/terminal-panes';
import { setPaneVisibility } from '@/lib/study-dock-host';
function Pane({ api, params }: IDockviewPanelProps<{ id: string }>) {
  const dock = useWorkspaceDock(), { registerSlot } = dock, host = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = host.current; registerSlot(params.id, node);
    setPaneVisibility(node, api.isVisible, 'flex');
    const visibility = api.onDidVisibilityChange(event => { setPaneVisibility(node, event.isVisible, 'flex'); });
    return () => { visibility.dispose(); registerSlot(params.id, null); };
  }, [api, params.id, registerSlot]);
  return <section ref={host} data-workspace-pane={params.id} data-practice-pane={dock.config.namespace === 'practice' ? params.id : undefined} data-notes-pane={dock.config.namespace === 'notes' ? params.id : undefined} aria-label={dock.config.paneTitles[params.id] || terminalPaneTitle(params.id)} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel">{params.id === 'browser' && <BrowserPane />}{terminalPaneKind(params.id) && <TerminalPane id={params.id} />}</section>;
}
function Tab(props: IDockviewPanelHeaderProps) { const dock = useWorkspaceDock(); return <FocusablePaneTab {...props} onClose={() => { void dock.close(props.api.id); }} />; }
const components = { practice: Pane, notes: Pane, design: Pane };
const Empty = () => <div className="flex h-full items-center justify-center p-4 text-sm text-muted">Choose content above and add a pane. Your work is still saved.</div>;
function defaultLayout(dock: ReturnType<typeof useWorkspaceDock>, compact: boolean) {
  const api = dock.api.current; if (!api) return;
  parkWorkspacePanes(dock.scope); api.clear();
  for (const [index, id] of dock.config.defaults.entries()) api.addPanel({ id, component: dock.config.namespace, title: dock.config.paneTitles[id], params: { id }, renderer: 'always', initialWidth: dock.config.widths?.[id], position: index ? { referencePanel: dock.config.defaults[index - 1], direction: compact ? 'within' : 'right' } : undefined });
  for (const [id, referencePanel] of Object.entries(dock.config.tabs ?? {})) api.addPanel({ id, component: dock.config.namespace, title: dock.config.paneTitles[id], params: { id }, renderer: 'always', position: { referencePanel, direction: 'within' }, inactive: true });
  // Apply side-pane widths after all groups exist, leaving the remaining room to the editor.
  if (compact) api.getPanel(dock.config.namespace === 'notes' ? 'editor' : dock.config.defaults[0])?.api.setActive();
  if (!compact) for (const id of [...dock.config.defaults].reverse()) { const width = dock.config.widths?.[id]; if (width) api.getPanel(id)?.group.api.setSize({ width: Math.min(width, api.width * .3) }); }
  if (!compact && dock.config.widths) {
    const flexible = dock.config.defaults.filter(id => !dock.config.widths?.[id]);
    if (flexible.length === 1) {
      const sides = dock.config.defaults.reduce((total, id) => total + Math.min(dock.config.widths?.[id] ?? 0, api.width * .3), 0);
      api.getPanel(flexible[0])?.group.api.setSize({ width: Math.max(200, api.width - sides) });
    }
  }
}
export function DockLayoutWorkspace() {
  const dock = useWorkspaceDock(), latest = useRef(dock), desktopBrowser = useDesktopBrowser(), desktopTerminal = useDesktopTerminal();
  const [focusApi, setFocusApi] = useState<DockviewApi | null>(null);
  const [choice, setChoice] = useState(Object.keys(dock.config.paneTitles)[0]), [direction, setDirection] = useState<'right' | 'below' | 'within' | null>(null);
  const [names, setNames] = useState<string[]>([]), [selected, setSelected] = useState(''), [name, setName] = useState(''), [message, setMessage] = useState('');
  const [layoutOpen, setLayoutOpen] = useState(false);
  const layoutButton = useRef<HTMLButtonElement>(null), layoutId = useId();
  const practice = dock.config.namespace === 'practice';
  const key = `${dock.config.namespace}-dock-layout:${dock.config.ownerId}`, namedKey = `${dock.config.namespace}-dock-presets:${dock.config.ownerId}`;
  useEffect(() => { latest.current = dock; }, [dock]);
  const persistence = useDockPersistence({ key, read: dock.config.read, serialize: dock.config.serialize, park: () => parkWorkspacePanes(dock.scope), beforeChange: dock.guard, defaults: (_api, compact) => defaultLayout(dock, compact), onError: setMessage });
  useEffect(() => {
    // Restore the live API after React replays mount effects in development.
    if (focusApi) latest.current.setApi(focusApi);
    return () => { latest.current.setApi(null); };
  }, [focusApi]);
  const onReady = ({ api }: DockviewReadyEvent) => {
    dock.setApi(api); setFocusApi(api); persistence.initialize(api);
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); if (presets && typeof presets === 'object' && !Array.isArray(presets)) setNames(Object.keys(presets)); } catch {}
    if (dock.config.namespace === 'practice' && new URLSearchParams(location.search).get('tab') === 'solution') dock.open('solution');
    if (dock.config.namespace === 'notes' && new URLSearchParams(location.search).has('graph')) dock.open('graph');
  };
  const restore = async (value: unknown) => {
    const saved = dock.config.read(value);
    if (!saved) { setMessage('That layout is invalid or belongs to another workspace.'); return; }
    if (!await dock.guard() || !dock.api.current) return;
    const previous = dock.api.current.toJSON(); persistence.prepare(); parkWorkspacePanes(dock.scope);
    try { dock.api.current.fromJSON(saved); setMessage('Layout restored.'); }
    catch { parkWorkspacePanes(dock.scope); dock.api.current.fromJSON(previous); setMessage('Could not restore the layout. The previous panes have been kept.'); }
  };
  const save = () => {
    if (!dock.api.current || !name.trim()) return;
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); const value = dock.config.serialize(dock.api.current.toJSON()); const updated = { ...presets, [name.trim()]: value }; localStorage.setItem(namedKey, JSON.stringify(updated)); setNames(Object.keys(updated)); setSelected(name.trim()); setMessage(`Saved “${name.trim()}”.`); }
    catch { setMessage('Could not save the layout. Device storage may be full.'); }
  };
  const defaultDirection = persistence.compact ? 'within' : 'right';
  const openQuickPane = (id: 'board' | 'browser') => {
    if (focusApi?.hasMaximizedGroup() && !focusApi.getPanel(id)?.api.isMaximized()) focusApi.exitMaximizedGroup();
    dock.open(id, defaultDirection);
    setLayoutOpen(false);
  };
  const paneControls = <>
    <select aria-label="Pane content" value={choice} onChange={event => setChoice(event.target.value)}>{Object.entries(dock.config.paneTitles).filter(([id]) => id !== 'browser' || desktopBrowser).map(([id, title]) => <option key={id} value={id}>{title}</option>)}{desktopTerminal && <><option value="new:terminal">New terminal</option><option value="new:herdr">Herdr session</option></>}</select>
    <select aria-label="New pane placement" value={direction ?? defaultDirection} onChange={event => setDirection(event.target.value as typeof direction)}><option value="right">Split right</option><option value="below">Split below</option><option value="within">As a tab</option></select>
    <button type="button" onClick={() => dock.open(choice, direction ?? defaultDirection)}>＋ Add pane</button>
    <PaneFocusControls api={focusApi} />
  </>;
  const terminalControls = <TerminalSessions onOpen={id => dock.open(id, defaultDirection)} />;
  const presetControls = <>
      <select aria-label={`Saved ${dock.config.namespace} layouts`} value={selected} onChange={event => { const next = event.target.value; setSelected(next); setName(next); if (next) try { void restore(JSON.parse(localStorage.getItem(namedKey) || '{}')[next]); } catch { setMessage('Could not read saved layouts.'); } }}><option value="">Saved layouts</option>{names.map(value => <option key={value}>{value}</option>)}</select>
      <input aria-label="Layout name" placeholder="Layout name…" maxLength={80} value={name} onChange={event => setName(event.target.value)} /><button onClick={save} disabled={!name.trim()}>Save layout</button>
      {selected && <button onClick={() => { try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); delete presets[selected]; localStorage.setItem(namedKey, JSON.stringify(presets)); setNames(Object.keys(presets)); setSelected(''); setName(''); } catch { setMessage('Could not delete the layout.'); } }}>Delete layout</button>}
      <button onClick={() => { void dock.guard().then(ok => { if (ok && dock.api.current) { persistence.prepare(); defaultLayout(dock, persistence.compact); setSelected(''); } }); }}>Reset panes</button>
  </>;
  return <div data-workspace-docking={dock.config.namespace} data-practice-docking={practice ? '' : undefined} data-notes-docking={dock.config.namespace === 'notes' ? '' : undefined} className={s.workspace}>
    {practice ? <div className={s.practiceControls} onKeyDown={event => {
      if (!layoutOpen || event.key !== 'Escape') return;
      // Keep the pane's existing Escape shortcut when Restore panes has focus.
      if (focusApi?.hasMaximizedGroup() && event.target instanceof HTMLButtonElement && event.target.getAttribute('aria-pressed') === 'true') return;
      event.preventDefault();
      event.stopPropagation();
      setLayoutOpen(false);
      layoutButton.current?.focus();
    }}>
      <div data-workspace-toolbar className={s.toolbar}>
        <button type="button" ref={layoutButton} aria-expanded={layoutOpen} aria-controls={layoutId} onClick={() => setLayoutOpen(open => !open)}>
          Layout <span aria-hidden="true">{layoutOpen ? '▴' : '▾'}</span>
        </button>
        <button type="button" disabled={!focusApi} onClick={() => openQuickPane('board')}>Drawing board</button>
        {desktopBrowser && <button type="button" disabled={!focusApi} onClick={() => openQuickPane('browser')}>Browser</button>}
      </div>
      <div id={layoutId} hidden={!layoutOpen} className={`${s.toolbar} ${s.layoutOptions}`}>
        <div className={s.layoutGroup} role="group" aria-label="Panes">{paneControls}</div>
        <div className={s.layoutGroup} role="group" aria-label="Layouts">{presetControls}</div>
        {desktopTerminal && <div className={s.layoutGroup} role="group" aria-label="Terminals">{terminalControls}</div>}
      </div>
    </div> : <div data-workspace-toolbar className={s.toolbar}>
      {paneControls}{terminalControls}<span className={s.spacer} />{presetControls}
    </div>}
    {(message || dock.error) && <p role="status" className="px-3 py-1 text-xs text-amber-200">{dock.error || message}</p>}
    <BrowserDockController api={focusApi} scope={dock.scope} onOpen={() => dock.open('browser', persistence.compact ? 'within' : 'right')} onClose={() => { void dock.close('browser'); }} />
    <div className={s.canvas}><DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} theme={themeDark} dndStrategy="pointer" disableFloatingGroups defaultRenderer="always" watermarkComponent={Empty} getTabContextMenuItems={() => []} /></div>
    <p data-workspace-hint className={s.hint}>Drag tabs to split or stack panes. Double-click a tab to maximize or restore. Closing a pane keeps its content. Layouts are saved on this device.</p>
  </div>;
}
