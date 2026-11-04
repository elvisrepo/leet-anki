'use client';
import { useEffect, useRef, useState } from 'react';
import { DockviewReact, DockviewDefaultTab, themeDark, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps, type IDockviewPanelHeaderProps } from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import { PRACTICE_PANES, readPracticeLayout, type PracticePane, type PracticeLayout } from '@/lib/practice-dock-layout';
import { parkPracticePanes, usePracticeDock } from './dock-context';
import s from '../study/dock-workspace.module.css';
function Pane({ api, params }: IDockviewPanelProps<{ id: PracticePane }>) {
  const { registerSlot } = usePracticeDock(), host = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = host.current; registerSlot(params.id, node);
    if (node) node.inert = !api.isVisible;
    const visibility = api.onDidVisibilityChange(event => { if (node) node.inert = !event.isVisible; });
    return () => { visibility.dispose(); registerSlot(params.id, null); };
  }, [api, params.id, registerSlot]);
  return <section ref={host} data-practice-pane={params.id} aria-label={PRACTICE_PANES[params.id]} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-panel" />;
}
function Tab(props: IDockviewPanelHeaderProps) { const dock = usePracticeDock(); return <DockviewDefaultTab {...props} closeActionOverride={() => { void dock.close(props.api.id); }} />; }
const components = { practice: Pane };
const Empty = () => <div className="flex h-full items-center justify-center p-4 text-sm text-muted">Choose content above and add a pane. Your work is still saved.</div>;
function defaultLayout(api: DockviewApi, problemId: number) {
  parkPracticePanes(problemId); api.clear();
  for (const [index, id] of (['problem', 'board', 'code'] as const).entries()) api.addPanel({ id, component: 'practice', title: PRACTICE_PANES[id], params: { id }, renderer: 'always', position: index ? { referencePanel: index === 1 ? 'problem' : 'board', direction: 'right' } : undefined });
}
export function PracticeDockWorkspace() {
  const dock = usePracticeDock(), dispose = useRef<(() => void) | null>(null), latest = useRef(dock);
  const [choice, setChoice] = useState<PracticePane>('notes'), [direction, setDirection] = useState<'right' | 'below' | 'within'>('right');
  const [names, setNames] = useState<string[]>([]), [selected, setSelected] = useState(''), [name, setName] = useState(''), [message, setMessage] = useState('');
  const key = `practice-dock-layout:${dock.problemId}`, namedKey = `practice-dock-presets:${dock.problemId}`;
  useEffect(() => { latest.current = dock; }, [dock]);
  useEffect(() => () => { dispose.current?.(); latest.current.setApi(null); }, []);
  const onReady = ({ api }: DockviewReadyEvent) => {
    dock.setApi(api);
    try { const saved = readPracticeLayout(JSON.parse(localStorage.getItem(key) || 'null'), dock.problemId); if (saved) api.fromJSON(saved.layout); else defaultLayout(api, dock.problemId); }
    catch { parkPracticePanes(dock.problemId); defaultLayout(api, dock.problemId); setMessage('The saved layout could not load. The default panes are open; your work is intact.'); }
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); if (presets && typeof presets === 'object' && !Array.isArray(presets)) setNames(Object.keys(presets)); } catch {}
    const changed = api.onDidLayoutChange(() => { try { localStorage.setItem(key, JSON.stringify({ version: 1, problemId: dock.problemId, layout: api.toJSON() })); } catch { setMessage('Could not save this layout on your device. Content saves separately.'); } });
    dispose.current = () => changed.dispose();
    if (new URLSearchParams(location.search).get('tab') === 'solution') dock.open('solution');
  };
  const restore = async (value: unknown) => {
    const saved = readPracticeLayout(value, dock.problemId);
    if (!saved) { setMessage('That layout is invalid or belongs to another problem.'); return; }
    if (!await dock.guard() || !dock.api.current) return;
    const previous = dock.api.current.toJSON(); parkPracticePanes(dock.problemId);
    try { dock.api.current.fromJSON(saved.layout); setMessage('Layout restored.'); }
    catch { parkPracticePanes(dock.problemId); dock.api.current.fromJSON(previous); setMessage('Could not restore the layout. The previous panes have been kept.'); }
  };
  const save = () => {
    if (!dock.api.current || !name.trim()) return;
    try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); const value: PracticeLayout = { version: 1, problemId: dock.problemId, layout: dock.api.current.toJSON() }; const updated = { ...presets, [name.trim()]: value }; localStorage.setItem(namedKey, JSON.stringify(updated)); setNames(Object.keys(updated)); setSelected(name.trim()); setMessage(`Saved “${name.trim()}”.`); }
    catch { setMessage('Could not save the layout. Device storage may be full.'); }
  };
  return <div data-practice-docking className={s.workspace}>
    <div className={s.toolbar}>
      <select aria-label="Pane content" value={choice} onChange={event => setChoice(event.target.value as PracticePane)}>{Object.entries(PRACTICE_PANES).map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select>
      <select aria-label="New pane placement" value={direction} onChange={event => setDirection(event.target.value as typeof direction)}><option value="right">Split right</option><option value="below">Split below</option><option value="within">As a tab</option></select>
      <button onClick={() => dock.open(choice, direction)}>＋ Add pane</button><span className={s.spacer} />
      <select aria-label="Saved practice layouts" value={selected} onChange={event => { const next = event.target.value; setSelected(next); setName(next); if (next) try { void restore(JSON.parse(localStorage.getItem(namedKey) || '{}')[next]); } catch { setMessage('Could not read saved layouts.'); } }}><option value="">Saved layouts</option>{names.map(value => <option key={value}>{value}</option>)}</select>
      <input aria-label="Layout name" placeholder="Layout name…" maxLength={80} value={name} onChange={event => setName(event.target.value)} /><button onClick={save} disabled={!name.trim()}>Save layout</button>
      {selected && <button onClick={() => { try { const presets = JSON.parse(localStorage.getItem(namedKey) || '{}'); delete presets[selected]; localStorage.setItem(namedKey, JSON.stringify(presets)); setNames(Object.keys(presets)); setSelected(''); setName(''); } catch { setMessage('Could not delete the layout.'); } }}>Delete layout</button>}
      <button onClick={() => { void dock.guard().then(ok => { if (ok && dock.api.current) { defaultLayout(dock.api.current, dock.problemId); setSelected(''); } }); }}>Reset panes</button>
    </div>
    {(message || dock.error) && <p role="status" className="px-3 py-1 text-xs text-amber-200">{dock.error || message}</p>}
    <div className={s.canvas}><DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} theme={themeDark} dndStrategy="pointer" disableFloatingGroups defaultRenderer="always" watermarkComponent={Empty} getTabContextMenuItems={() => []} /></div>
    <p className={s.hint}>Drag tabs to split or stack panes. Closing a pane keeps its content. Layouts are saved on this device for this problem.</p>
  </div>;
}
