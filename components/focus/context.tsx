'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { FocusCommand, FocusPayload } from '@/lib/focus/model';

type FocusContextValue = { data: FocusPayload | null; error: string; pending: boolean; refresh: () => Promise<void>; act: (command: FocusCommand, reviewDate?: string) => Promise<boolean>; now: number; notifications: () => void };
const Context = createContext<FocusContextValue | null>(null);
export const useFocus = () => { const value = useContext(Context); if (!value) throw new Error('Focus provider missing.'); return value; };
export function FocusProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname(), disabled = pathname === '/login' || pathname === '/capture';
  const [data, setData] = useState<FocusPayload | null>(null), [error, setError] = useState(''), [loadError, setLoadError] = useState(''), [pending, setPending] = useState(false), [now, setNow] = useState(0);
  const state = useRef<FocusPayload | null>(null), busy = useRef(false), generation = useRef(0), offset = useRef(0);
  const accept = useCallback((next: FocusPayload) => { offset.current = Date.parse(next.day.serverNow) - Date.now(); state.current = next; setData(next); setNow(Date.now() + offset.current); }, []);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    const ticket = ++generation.current;
    try { const response = await fetch('/api/focus', { cache: 'no-store' }); const next = await response.json(); if (!response.ok) throw new Error(next.error); if (ticket === generation.current && !busy.current) { accept(next); setLoadError(''); } }
    catch (error) { if (ticket === generation.current) setLoadError(error instanceof Error ? error.message : 'Focus is unavailable.'); }
  }, [accept]);
  useEffect(() => {
    if (disabled) return;
    const load = () => { void refresh(); };
    load(); const poll = setInterval(load, 15000); window.addEventListener('focus', load); window.addEventListener('online', load); document.addEventListener('visibilitychange', load);
    return () => { clearInterval(poll); window.removeEventListener('focus', load); window.removeEventListener('online', load); document.removeEventListener('visibilitychange', load); };
  }, [disabled, refresh]);
  useEffect(() => { const tick = setInterval(() => setNow(Date.now() + offset.current), 1000); return () => clearInterval(tick); }, []);
  const act = useCallback(async (command: FocusCommand, reviewDate?: string) => {
    if (busy.current || !state.current) return false;
    busy.current = true; generation.current++; setPending(true); setError('');
    try {
      const day = state.current.day;
      const response = await fetch('/api/focus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: day.date, revision: day.revision, command, reviewDate }) });
      const next = await response.json();
      if (!response.ok) {
        if (response.status === 409) { const latest = await fetch('/api/focus', { cache: 'no-store' }); if (latest.ok) accept(await latest.json()); }
        throw new Error(next.error);
      }
      accept(next); return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save Focus. Retry when connected.'); return false; }
    finally { busy.current = false; setPending(false); }
  }, [accept]);
  const notifications = useCallback(() => { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); }, []);
  const rest = data?.day.active?.kind === 'break' ? data.day.active : null;
  useEffect(() => {
    if (!rest || !rest.notify || now < Date.parse(rest.dueAt)) return;
    const key = `leetanki:focus-notified:${rest.id}:${rest.dueAt}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { return; }
    if ('Notification' in window && Notification.permission === 'granted') {
      try { const notification = new Notification('Break countdown finished', { body: 'Start your next focus session when you’re ready. Your actual break is still being recorded.', tag: `focus-break-${rest.id}` }); notification.onclick = () => { window.focus(); router.push('/focus'); }; } catch { /* The visible ready state remains available without OS notifications. */ }
    }
    if (data?.preferences.sound) {
      try { const audio = new AudioContext(), oscillator = audio.createOscillator(), gain = audio.createGain(); oscillator.connect(gain); gain.connect(audio.destination); gain.gain.value = 0.07; oscillator.frequency.value = 660; oscillator.start(); oscillator.stop(audio.currentTime + 0.4); oscillator.onended = () => { void audio.close(); }; } catch { /* Audio may require an earlier user gesture. */ }
    }
  }, [rest, now, data?.preferences.sound, router]);
  return <Context.Provider value={{ data, error: error || loadError, pending, refresh, act, now, notifications }}>{children}</Context.Provider>;
}
/** This bar occupies real layout space, so native Browser panes cannot cover its controls. */
export function FocusControl() {
  const { data, error, pending, act, now } = useFocus(), pathname = usePathname(), bar = useRef<HTMLDivElement>(null);
  const visible = pathname !== '/focus' && pathname !== '/login' && pathname !== '/capture' && !!data && !data.day.finished && !!(data.day.active || data.day.latest);
  useEffect(() => {
    const node = bar.current;
    if (!visible || !node) return;
    const measure = () => document.documentElement.style.setProperty('--focus-bar-height', `${node.getBoundingClientRect().height}px`);
    document.documentElement.dataset.focusBar = 'true';
    const observer = new ResizeObserver(measure); observer.observe(node); measure();
    return () => { observer.disconnect(); delete document.documentElement.dataset.focusBar; document.documentElement.style.removeProperty('--focus-bar-height'); };
  }, [visible]);
  if (!visible || !data) return null;
  const active = data.day.active, rest = active?.kind === 'break' ? active : null;
  return <div ref={bar} data-focus-control className="sticky top-0 z-40 shrink-0 border-b border-accent/30 bg-panel px-4 py-2"><div className="flex items-center gap-3 text-sm"><Link href="/focus" className="min-w-0 flex-1 truncate"><span className="mr-3 text-accent">{active?.kind === 'focus' ? 'Focusing' : rest && now < Date.parse(rest.dueAt) ? `Break · ${breakClock(rest.dueAt, now)}` : rest ? 'Break · ready to focus' : 'Ready to focus'}</span><span className="hidden sm:inline">{active?.kind === 'focus' ? active.title : 'Open Focus'}</span></Link>{active?.kind === 'focus' ? <button disabled={pending} onClick={() => { void act({ type: 'end' }); }} className="shrink-0 rounded-lg border border-panel-border px-3 py-1.5">End Focus</button> : <Link className="shrink-0 rounded-lg bg-accent-strong px-3 py-1.5" href="/focus">{rest && now < Date.parse(rest.dueAt) ? 'Break controls' : 'Start next focus'}</Link>}</div>{error && <p role="alert" className="mt-1 text-xs text-amber-300">{error}</p>}</div>;
}

export function breakClock(dueAt: string, now: number) { const seconds = Math.max(0, Math.ceil((Date.parse(dueAt) - now) / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }
