'use client';
import { useRef, useState, useSyncExternalStore } from 'react';
import { NOTES_SIDEBAR_DEFAULT, notesSidebarWidth } from '@/lib/notes-context';
import type { NotesContextTab } from './notes-context-sidebar';

const mediaQuery = '(min-width: 1280px)';
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('notes-layout-change', callback);
  const media = window.matchMedia(mediaQuery);
  media.addEventListener('change', callback);
  return () => { window.removeEventListener('storage', callback); window.removeEventListener('notes-layout-change', callback); media.removeEventListener('change', callback); };
}
function read(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string) { try { window.localStorage.setItem(key, value); window.dispatchEvent(new Event('notes-layout-change')); } catch { /* Keep the session preference when storage is unavailable. */ } }
export function useNotesSidebar(initialGraph: boolean) {
  const desktop = useSyncExternalStore(subscribe, () => window.matchMedia(mediaQuery).matches, () => false);
  const storedWidth = useSyncExternalStore(subscribe, () => read('notes-context-width'), () => null);
  const storedCollapsed = useSyncExternalStore(subscribe, () => read('notes-context-collapsed'), () => null);
  const [widthOverride, setWidth] = useState<number | null>(null);
  const width = widthOverride ?? notesSidebarWidth(storedWidth ? Number(storedWidth) : NOTES_SIDEBAR_DEFAULT);
  const [collapsedOverride, setCollapsed] = useState<boolean | null>(null);
  const collapsed = collapsedOverride ?? (initialGraph ? false : storedCollapsed === 'true');
  const [mobileOpen, setMobileOpen] = useState(initialGraph);
  const [tab, setTab] = useState<NotesContextTab>(initialGraph ? 'graph' : 'connections');
  const dragging = useRef<{ x: number; width: number } | null>(null);
  const latestWidth = useRef(width);
  const open = desktop ? !collapsed : mobileOpen;
  const close = () => { if (desktop) { setCollapsed(true); write('notes-context-collapsed', 'true'); } else setMobileOpen(false); };
  const show = (next?: NotesContextTab) => { if (next) setTab(next); if (desktop) { setCollapsed(false); write('notes-context-collapsed', 'false'); } else setMobileOpen(true); };
  const resize = (value: number) => { const next = notesSidebarWidth(value); latestWidth.current = next; setWidth(next); return next; };
  return { desktop, open, width, tab, setTab, close, show, toggle: () => open ? close() : show(),
    separator: {
      onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => { event.preventDefault(); dragging.current = { x: event.clientX, width }; latestWidth.current = width; event.currentTarget.setPointerCapture(event.pointerId); },
      onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => { if (dragging.current) resize(dragging.current.width + dragging.current.x - event.clientX); },
      onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => { dragging.current = null; event.currentTarget.releasePointerCapture(event.pointerId); write('notes-context-width', String(latestWidth.current)); },
      onPointerCancel: () => { dragging.current = null; },
      onDoubleClick: () => { resize(NOTES_SIDEBAR_DEFAULT); write('notes-context-width', String(NOTES_SIDEBAR_DEFAULT)); },
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = resize(event.key === 'Home' ? 280 : event.key === 'End' ? 520 : width + (event.key === 'ArrowLeft' ? 16 : -16));
        write('notes-context-width', String(next));
      },
    },
  };
}
