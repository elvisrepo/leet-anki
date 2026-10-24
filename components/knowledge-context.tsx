'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { KnowledgeDocument } from '@/lib/knowledge';

const Context = createContext<{ documents: KnowledgeDocument[]; loading: boolean; error: boolean; refresh: () => Promise<void>; ensure: () => void } | null>(null);
export function KnowledgeProvider({ children }: { children: React.ReactNode }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requested = useRef(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const response = await fetch('/api/knowledge', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load notes');
      const result = await response.json() as KnowledgeDocument[];
      if (id === sequence.current) { setDocuments(result); setError(false); }
    } catch { if (id === sequence.current) setError(true); }
    finally { if (id === sequence.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const change = () => { if (requested.current) void refresh(); };
    window.addEventListener('knowledge-changed', change);
    return () => window.removeEventListener('knowledge-changed', change);
  }, [refresh]);
  const request = useCallback(async () => { requested.current = true; await refresh(); }, [refresh]);
  const ensure = useCallback(() => { if (!requested.current) { requested.current = true; void refresh(); } }, [refresh]);
  return <Context.Provider value={{ documents, loading, error, refresh: request, ensure }}>{children}</Context.Provider>;
}
export function useKnowledge() {
  const value = useContext(Context);
  if (!value) throw new Error('KnowledgeProvider is required');
  const { ensure } = value;
  useEffect(() => { ensure(); }, [ensure]);
  return value;
}
export function notifyKnowledgeChanged() { window.dispatchEvent(new Event('knowledge-changed')); }
