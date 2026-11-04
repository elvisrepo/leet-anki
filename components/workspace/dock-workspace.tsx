'use client';
import { useEffect, useRef, useState } from 'react';
import { DockviewReact, themeDark, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps, type IDockviewPanelHeaderProps } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { parkWorkspacePanes, useWorkspaceDock } from './dock-context';
import s from '../study/dock-workspace.module.css';
import { FocusablePaneTab, PaneFocusControls } from './pane-focus';
function Pane({ api, params }: IDockviewPanelProps<{ id: string }>) {
  const dock = useWorkspaceDock(), { registerSlot } = dock, host = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = host.current; registerSlot(params.id, node);
    if (node) node.inert = !api.isVisible;
    const visibility = api.onDidVisibilityChange(event => { if (node) node.inert = !event.isVisible; });
    return () => { visibility.dispose(); registerSlot(params.id, null); };
  }, [api, params.id, registerSlot]);
  return <section ref={host} data-workspace-pane={params.id} data-practice-pane={dock.config.namespace === 'practice' ? params.id : undefined} data-notes-pane={dock.config.namespace === 'notes' ? params.id : undefined} aria-label={dock.config.paneTitles[params.id]} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel" />;
}
function Tab(props: IDockviewPanelHeaderProps) { const dock = useWorkspaceDock(); return <FocusablePaneTab {...props} onClose={() => { void dock.close(props.api.id); }} />; }
const components = { practice: Pane, notes: Pane };
const Empty = () => <div className="flex h-full items-center justify-center p-4 text-sm text-muted">Choose content above and add a pane. Your work is still saved.</div>;
function defaultLayout(dock: ReturnType<typeof useWorkspaceDock>) {
  const api = dock.api.current; if (!api) return;
  parkWorkspacePanes(dock.scope); api.clear();
  for (const [index, id] of dock.config.defaults.entries()) api.addPanel({ id, component: dock.config.namespace, title: dock.config.paneTitles[id], params: { id }, renderer: 'always', initialWidth: dock.config.widths?.[id], position: index ? { referencePanel: dock.config.defaults[index - 1], direction: 'right' } : undefined });
  // Apply side-pane widths after all groups exist, leaving the remaining room to the editor.
  for (const id of [...dock.config.defaults].reverse()) { const width = dock.config.widths?.[id]; if (width) api.getPanel(id)?.group.api.setSize({ width: Math.min(width, api.width * .3) }); }
}
export function DockLayoutWorkspace() {
  const dock = useWorkspaceDock(), dispose = useRef<(() => void) | null>(null), latest = useRef(dock);
  const [focusApi, setFocusApi] = useState<DockviewApi | null>(null);
  const [choice, setChoice] = useState(Object.keys(dock.config.paneTitles)[0]), [direction, setDirection] = useState<'right' | 'below' | 'within'>('right');
  const [names, setNames] = useState<string[]>([]), [selected, setSelected] = useState(''), [name, setName] = useState(''), [message, setMessage] = useState('');
  const key = `${dock.config.namespace}-dock-layout:${dock.config.ownerId}`, namedKey = `${dock.config.namespace}-dock-presets:${dock.config.ownerId}`;
  useEffect(() => { latest.current = dock; }, [dock]);
  useEffect(() => () => { dispose.current?.(); latest.current.setApi(null); }, []);
  const onReady = ({ api }: DockviewReadyEvent) => {
    dock.setApi(api); setFocusApi(api);
    try { const saved = dock.config.read(JSON.parse(localStorage.getItem(key) || 'null')); if (saved) api.fromJSON(saved); else defaultLayout(dock); }
    catch { parkWorkspacePanes(dock.scope); defaultLayout(dock); setMessage('The saved layout could not load. The default panes are open; your work is intact.'); }
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); if (presets && typeof presets === 'object' && !Array.isArray(presets)) setNames(Object.keys(presets)); } catch {}
    const changed = api.onDidLayoutChange(() => { try { localStorage.setItem(key, JSON.stringify(dock.config.serialize(api.toJSON()))); } catch { setMessage('Could not save this layout on your device. Content saves separately.'); } });
    dispose.current = () => changed.dispose();
    if (dock.config.namespace === 'practice' && new URLSearchParams(location.search).get('tab') === 'solution') dock.open('solution');
    if (dock.config.namespace === 'notes' && new URLSearchParams(location.search).has('graph')) dock.open('graph');
  };
  const restore = async (value: unknown) => {
    const saved = dock.config.read(value);
    if (!saved) { setMessage('That layout is invalid or belongs to another workspace.'); return; }
    if (!await dock.guard() || !dock.api.current) return;
    const previous = dock.api.current.toJSON(); parkWorkspacePanes(dock.scope);
    try { dock.api.current.fromJSON(saved); setMessage('Layout restored.'); }
    catch { parkWorkspacePanes(dock.scope); dock.api.current.fromJSON(previous); setMessage('Could not restore the layout. The previous panes have been kept.'); }
  };
  const save = () => {
    if (!dock.api.current || !name.trim()) return;
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); const value = dock.config.serialize(dock.api.current.toJSON()); const updated = { ...presets, [name.trim()]: value }; localStorage.setItem(namedKey, JSON.stringify(updated)); setNames(Object.keys(updated)); setSelected(name.trim()); setMessage(`Saved “${name.trim()}”.`); }
    catch { setMessage('Could not save the layout. Device storage may be full.'); }
  };
  return <div data-workspace-docking={dock.config.namespace} data-practice-docking={dock.config.namespace === 'practice' ? '' : undefined} data-notes-docking={dock.config.namespace === 'notes' ? '' : undefined} className={s.workspace}>
    <div className={s.toolbar}>
      <select aria-label="Pane content" value={choice} onChange={event => setChoice(event.target.value)}>{Object.entries(dock.config.paneTitles).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select>
      <select aria-label="New pane placement" value={direction} onChange={event => setDirection(event.target.value as typeof direction)}><option value="right">Split right</option><option value="below">Split below</option><option value="within">As a tab</option></select>
      <button onClick={() => dock.open(choice, direction)}>＋ Add pane</button><PaneFocusControls api={focusApi} /><span className={s.spacer} />
      <select aria-label={`Saved ${dock.config.namespace} layouts`} value={selected} onChange={event => { const next = event.target.value; setSelected(next); setName(next); if (next) try { void restore(JSON.parse(localStorage.getItem(namedKey) || '{}')[next]); } catch { setMessage('Could not read saved layouts.'); } }}><option value="">Saved layouts</option>{names.map(value => <option key={value}>{value}</option>)}</select>
      <input aria-label="Layout name" placeholder="Layout name…" maxLength={80} value={name} onChange={event => setName(event.target.value)} /><button onClick={save} disabled={!name.trim()}>Save layout</button>
      {selected && <button onClick={() => { try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); delete presets[selected]; localStorage.setItem(namedKey, JSON.stringify(presets)); setNames(Object.keys(presets)); setSelected(''); setName(''); } catch { setMessage('Could not delete the layout.'); } }}>Delete layout</button>}
      <button onClick={() => { void dock.guard().then(ok => { if (ok && dock.api.current) { defaultLayout(dock); setSelected(''); } }); }}>Reset panes</button>
    </div>
    {(message || dock.error) && <p role="status" className="px-3 py-1 text-xs text-amber-200">{dock.error || message}</p>}
    <div className={s.canvas}><DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} theme={themeDark} dndStrategy="pointer" disableFloatingGroups defaultRenderer="always" watermarkComponent={Empty} getTabContextMenuItems={() => []} /></div>
    <p className={s.hint}>Drag tabs to split or stack panes. Double-click a tab to maximize or restore. Closing a pane keeps its content. Layouts are saved on this device.</p>
  </div>;
}
