'use client';
import { useSyncExternalStore } from 'react';
import { createAppHistory } from '@/lib/app-history';

type HistoryStore = { listeners: Set<() => void>; navigation?: ReturnType<typeof createAppHistory> };
const shared = globalThis as typeof globalThis & { __leetankiHistoryControls?: HistoryStore };
const store = shared.__leetankiHistoryControls ??= { listeners: new Set<() => void>() };
const listeners = store.listeners;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!store.navigation) {
    // Access to sessionStorage itself may be denied, as well as its methods.
    const storage = { getItem: (key: string) => window.sessionStorage.getItem(key), setItem: (key: string, value: string) => window.sessionStorage.setItem(key, value) };
    store.navigation = createAppHistory(window.history, storage, crypto.randomUUID(), () => listeners.forEach(notify => notify()));
    window.addEventListener('popstate', () => store.navigation?.pop());
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'ArrowLeft') store.navigation?.back(); else store.navigation?.forward();
    });
  }
  return () => { listeners.delete(listener); };
}
const snapshot = () => store.navigation?.snapshot() ?? '0:0';
export function HistoryControls() {
  const state = useSyncExternalStore(subscribe, snapshot, () => '0:0');
  const [back, forward] = state.split(':').map(value => value === '1');
  const button = 'cursor-pointer rounded-md border border-panel-border px-2 py-1.5 text-sm text-slate-200 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-30';
  return <div role="group" aria-label="Page history" className="flex shrink-0 items-center gap-1">
    <button type="button" aria-label="Back to previous view" title="Back (Alt+←)" disabled={!back} onClick={() => store.navigation?.back()} className={button}>←<span className="ml-1 hidden lg:inline">Back</span></button>
    <button type="button" aria-label="Forward to next view" title="Forward (Alt+→)" disabled={!forward} onClick={() => store.navigation?.forward()} className={button}>→</button>
  </div>;
}
