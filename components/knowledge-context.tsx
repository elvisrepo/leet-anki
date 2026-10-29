'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { KnowledgeDocument } from '@/lib/knowledge';
import { applyKnowledgeDelta, parseKnowledgeCursor, type KnowledgeDelta } from '@/lib/knowledge-index-model';

const CHANGE_KEY = 'leetanki:knowledge-changed';
const Context = createContext<{ documents: KnowledgeDocument[]; cursor: string; loading: boolean; error: boolean; refresh: () => Promise<void>; ensure: (seed?: KnowledgeDelta) => void } | null>(null);
export function KnowledgeProvider({ children }: { children: React.ReactNode }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [cursor, setCursor] = useState('');
  const cursorRef = useRef('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requested = useRef(false);
  const pending = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const apply = useCallback((delta: KnowledgeDelta) => {
    const before = parseKnowledgeCursor(cursorRef.current), next = parseKnowledgeCursor(delta.cursor);
    if (before && next && before.epoch === next.epoch && before.revision >= next.revision) return;
    setDocuments((previous) => applyKnowledgeDelta(previous, delta));
    cursorRef.current = delta.cursor;
    setCursor(delta.cursor);
    setError(false); setLoading(false);
  }, []);
  const refresh = useCallback((): Promise<void> => {
    requested.current = true;
    pending.current = true;
    if (running.current) return running.current;
    running.current = (async () => {
      while (pending.current) {
        pending.current = false;
        try {
          const response = await fetch(`/api/knowledge${cursorRef.current ? `?after=${encodeURIComponent(cursorRef.current)}` : ''}`, { cache: 'no-store' });
          if (!response.ok) throw new Error('Could not load notes');
          apply(await response.json() as KnowledgeDelta);
        } catch { setError(true); setLoading(false); }
      }
    })().finally(() => { running.current = null; });
    return running.current;
  }, [apply]);
  useEffect(() => {
    const change = () => { if (requested.current) void refresh(); };
    const visible = () => { if (document.visibilityState === 'visible') change(); };
    const storage = (event: StorageEvent) => { if (event.key === CHANGE_KEY) change(); };
    window.addEventListener('knowledge-changed', change);
    window.addEventListener('focus', change);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('knowledge-changed', change);
      window.removeEventListener('focus', change);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [refresh]);
  const ensure = useCallback((seed?: KnowledgeDelta) => {
    if (seed) { requested.current = true; apply(seed); }
    else queueMicrotask(() => { if (!requested.current) void refresh(); });
  }, [refresh, apply]);
  return <Context.Provider value={{ documents, cursor, loading, error, refresh, ensure }}>{children}</Context.Provider>;
}
export function useKnowledge(seed?: KnowledgeDelta) {
  const value = useContext(Context);
  if (!value) throw new Error('KnowledgeProvider is required');
  const { ensure } = value;
  useEffect(() => { ensure(seed); }, [ensure, seed]);
  return value;
}
export function notifyKnowledgeChanged() {
  window.dispatchEvent(new Event('knowledge-changed'));
  try { localStorage.setItem(CHANGE_KEY, crypto.randomUUID()); } catch { /* Same-window updates still work without storage. */ }
}
