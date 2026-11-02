'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import s from './source-focus.module.css';
const FocusContext = createContext<{ focused: boolean; epoch: number; setFocused: (value: boolean) => void } | null>(null);
export const useSourceFocus = () => useContext(FocusContext);
const ChromeContext = createContext(true);
export function SourceFocusProvider({ topicId, children }: { topicId: string; children: ReactNode }) {
  const [mode, setMode] = useState({ focused: false, epoch: 0 }), [ready, setReady] = useState(false);
  const focused = mode.focused;
  const key = `study-source-focus:${topicId}`;
  useEffect(() => { const frame = requestAnimationFrame(() => { try { setMode(before => ({ focused: localStorage.getItem(key) === 'on', epoch: before.epoch + 1 })); } catch {} setReady(true); }); return () => cancelAnimationFrame(frame); }, [key]);
  useEffect(() => { if (ready) try { localStorage.setItem(key, focused ? 'on' : 'off'); } catch {} }, [focused, ready, key]);
  return <FocusContext value={{ focused, epoch: mode.epoch, setFocused: value => setMode(before => before.focused === value ? before : { focused: value, epoch: before.epoch + 1 }) }}>{children}</FocusContext>;
}
export function SourceFocusToggle() {
  const focus = useContext(FocusContext); if (!focus) return null;
  return <button type="button" className={s.toggle} aria-pressed={focus.focused} onClick={() => focus.setFocused(!focus.focused)}>{focus.focused ? 'Show controls' : 'Focus view'}</button>;
}
/** Regions reveal only their own controls, without touching the mounted readers. */
export function SourceFocusRegion({ label, children, bottom = false, enabled = true }: { label: string; children: ReactNode; bottom?: boolean; enabled?: boolean }) {
  const focus = useContext(FocusContext), [peekEpoch, setPeek] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const focused = !!focus?.focused;
  const peek = focused && peekEpoch === focus?.epoch;
  return <ChromeContext value={!focused || peek}><div ref={rootRef} data-source-region={label} data-source-focused={focused && !peek ? 'true' : undefined} className={s.region}
    onPointerLeave={() => { if (!rootRef.current?.contains(document.activeElement)) setPeek(null); }}
    onFocusCapture={event => { const target = event.target as Element; if (target.closest('[data-source-region]') === rootRef.current && target.closest('[data-source-controls], [data-source-peek-button]')) setPeek(focus?.epoch ?? null); }}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPeek(null); }}
    onKeyDown={event => { if (event.key === 'Escape' && (event.target as Element).closest('[data-source-region]') === rootRef.current && (event.target as Element).closest('[data-source-controls], [data-source-peek-button]')) { event.stopPropagation(); rootRef.current?.querySelector<HTMLButtonElement>('[data-source-peek-button]')?.focus(); setPeek(null); } }}>
      {focused && enabled && <><div data-source-hotspot className={s.hotspot} aria-hidden="true" onPointerEnter={() => setPeek(focus?.epoch ?? null)} /><button data-source-peek-button type="button" aria-label={`Show ${label} controls`} title="Show all source controls" className={`${s.restore} ${bottom ? s.bottom : ''}`} onClick={() => focus?.setFocused(false)}>Show controls</button></>}
      {children}
    </div></ChromeContext>;
}
export function SourceControls({ children, className = '' }: { children: ReactNode; className?: string }) {
  const visible = useContext(ChromeContext);
  return <div data-source-controls hidden={!visible} className={className}>{children}</div>;
}
