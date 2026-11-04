'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useStudyDock } from './dock-context';
import { useSourceFocus } from './source-focus';
import s from './workspace-presentation.module.css';
type NativeState = { workspaceOnly: boolean; fullscreen: boolean };
declare global { interface Window { workspacePresentation?: { state(): Promise<NativeState>; setWorkspaceOnly(value: boolean): Promise<NativeState>; toggleFullscreen(): Promise<NativeState>; onState(callback: (state: NativeState) => void): () => void } } }
const Context = createContext<{
  active: boolean; setActive(value: boolean): void; hideMaterials: boolean; setHideMaterials(value: boolean): void;
  controls: boolean; setControls(value: boolean): void; fullscreen: boolean; toggleFullscreen(): void;
  preset: { ratio: number; sequence: number }; choosePreset(ratio: number): void; error: string;
} | null>(null);
export const useWorkspacePresentation = () => useContext(Context);
export function WorkspacePresentationProvider({ topicId, children }: { topicId: string; children: ReactNode }) {
  const [active, setActive] = useState(false), [hideMaterials, setHideMaterials] = useState(true), [controls, setControls] = useState(false), [fullscreen, setFullscreen] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState('');
  const [preset, setPreset] = useState({ ratio: 50, sequence: 0 });
  const focus = useSourceFocus(), key = `study-workspace-presentation:${topicId}`;
  useEffect(() => { const frame = requestAnimationFrame(() => { try { const saved = JSON.parse(localStorage.getItem(key) || 'null'); if (saved) { setActive(saved.active === true); setHideMaterials(saved.hideMaterials !== false); } } catch {} setReady(true); }); return () => cancelAnimationFrame(frame); }, [key]);
  useEffect(() => { if (ready) try { localStorage.setItem(key, JSON.stringify({ active, hideMaterials })); } catch {} }, [active, hideMaterials, ready, key]);
  useEffect(() => {
    const root = document.documentElement;
    if (active) { root.dataset.workspaceOnly = 'true'; root.dataset.workspaceSourceControls = controls ? 'show' : 'hide'; }
    else { delete root.dataset.workspaceOnly; delete root.dataset.workspaceSourceControls; }
    return () => { delete root.dataset.workspaceOnly; delete root.dataset.workspaceSourceControls; };
  }, [active, controls]);
  useEffect(() => { if (ready) void window.workspacePresentation?.setWorkspaceOnly(active).catch(() => setError('Desktop controls could not be hidden. Restart the desktop app to reconnect.')); }, [active, ready]);
  useEffect(() => () => { void window.workspacePresentation?.setWorkspaceOnly(false).catch(() => {}); }, []);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    const bridge = window.workspacePresentation;
    void bridge?.state().then(state => setFullscreen(state.fullscreen)).catch(() => {});
    const unsubscribe = bridge?.onState(state => setFullscreen(state.fullscreen));
    return () => { document.removeEventListener('fullscreenchange', sync); unsubscribe?.(); };
  }, []);
  useEffect(() => { const keydown = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key === 'Enter' && !event.repeat && !event.isComposing) { event.preventDefault(); setActive(before => !before); } }; window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown); }, []);
  const toggleFullscreen = async () => { try { if (window.workspacePresentation) setFullscreen((await window.workspacePresentation.toggleFullscreen()).fullscreen); else if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setError(''); } catch { setError('Fullscreen is unavailable. Use your window’s fullscreen shortcut.'); } };
  return <Context value={{ active, setActive, hideMaterials, setHideMaterials, controls, setControls: value => { setControls(value); if (value) focus?.setFocused(false); }, fullscreen, toggleFullscreen, preset, choosePreset: ratio => setPreset(before => ({ ratio, sequence: before.sequence + 1 })), error }}>{children}</Context>;
}
export function WorkspacePresentationMenu() {
  const mode = useWorkspacePresentation();
  const dock = useStudyDock();
  if (!mode?.active) return null;
  return <details data-workspace-menu className={s.menu}><summary>Workspace ▾</summary><div className={s.content}>
    <button onClick={() => mode.setActive(false)}>Restore navigation</button>{dock && <button onClick={() => dock.setEnabled(!dock.enabled)}>{dock.enabled ? 'Fixed layout' : 'Arrange panes'}</button>}
    <label><input type="checkbox" checked={mode.hideMaterials} onChange={event => mode.setHideMaterials(event.target.checked)} /> Hide materials sidebar</label>
    <label><input type="checkbox" checked={mode.controls} onChange={event => mode.setControls(event.target.checked)} /> Show source controls</label>
    <span>Video / PDF balance</span><VideoSizePresets />
    <button onClick={() => mode.toggleFullscreen()}>{mode.fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button>
    <small>Ctrl/⌘ + Shift + Enter restores navigation</small>{mode.error && <p role="alert">{mode.error}</p>}
  </div></details>;
}
export function VideoSizePresets() {
  const mode = useWorkspacePresentation();
  return <div className={s.presets}>{[[70, 'Prioritize video'], [50, 'Balanced'], [30, 'Prioritize PDF']].map(([ratio, label]) => <button key={ratio} type="button" onClick={() => mode?.choosePreset(Number(ratio))}>{label}</button>)}</div>;
}
