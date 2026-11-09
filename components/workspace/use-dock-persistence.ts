'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DockviewApi, SerializedDockview } from 'dockview-react';
const compactQuery = '(max-width: 767px)';
function subscribeCompact(notify: () => void) { const media = matchMedia(compactQuery); media.addEventListener('change', notify); return () => media.removeEventListener('change', notify); }
type Persistence = {
  key: string; read(value: unknown): SerializedDockview | null; serialize(layout: SerializedDockview): unknown;
  defaults(api: DockviewApi, compact: boolean): void; park(): void; beforeChange(): Promise<boolean>; onError(message: string): void;
};
/** Keep desktop arrangements intact while using a separate tabbed layout on small screens. */
export function useDockPersistence(options: Persistence) {
  const compact = useSyncExternalStore(subscribeCompact, () => matchMedia(compactQuery).matches, () => false);
  const latest = useRef(options), controller = useRef<DockviewApi | null>(null), activeKey = useRef('');
  const [activeApi, setActiveApi] = useState<DockviewApi | null>(null);
  const dispose = useRef<(() => void) | null>(null), loading = useRef(false), memory = useRef(new Map<string, unknown>());
  useEffect(() => { latest.current = options; }, [options]);
  const save = useCallback(() => {
    const api = controller.current; if (!api || loading.current || !activeKey.current) return;
    const value = latest.current.serialize(api.toJSON()); memory.current.set(activeKey.current, value);
    try { localStorage.setItem(activeKey.current, JSON.stringify(value)); }
    catch { latest.current.onError('Could not save this layout on your device. Content saves separately.'); }
  }, []);
  const load = (api: DockviewApi, small: boolean) => {
    const settings = latest.current;
    activeKey.current = settings.key + (small ? ':compact' : ''); loading.current = true;
    settings.park();
    try {
      const stored = memory.current.get(activeKey.current) ?? JSON.parse(localStorage.getItem(activeKey.current) || 'null');
      const saved = settings.read(stored);
      if (saved) api.fromJSON(saved); else settings.defaults(api, small);
    } catch {
      settings.park(); settings.defaults(api, small);
      settings.onError('The saved layout could not load. Default panes are open; your content is intact.');
    } finally { loading.current = false; }
    save();
  };
  useEffect(() => {
    const api = controller.current, nextKey = options.key + (compact ? ':compact' : '');
    if (!api || activeKey.current === nextKey) return;
    let cancelled = false;
    void (async () => {
      if (!await latest.current.beforeChange() || cancelled) return;
      save(); load(api, compact);
    })();
    return () => { cancelled = true; };
    // Saving and loading use the latest workspace callbacks; only a viewport/key change switches layouts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, options.key]);
  useEffect(() => {
    if (!activeApi) return;
    controller.current = activeApi;
    const changed = activeApi.onDidLayoutChange(save);
    dispose.current = () => changed.dispose();
    return () => { changed.dispose(); if (controller.current === activeApi) controller.current = null; };
  }, [activeApi, save]);
  return { compact, prepare: () => { const key = latest.current.key + (compact ? ':compact' : ''); if (activeKey.current !== key) { save(); activeKey.current = key; } }, initialize: (api: DockviewApi) => {
    dispose.current?.(); controller.current = api; load(api, compact);
    setActiveApi(api);
  } };
}
