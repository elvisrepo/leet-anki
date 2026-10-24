'use client';
import { useEffect, useState } from 'react';
const emptyIds = new Set<string>();
export function useKnowledgeSearch(query: string, cursor: string) {
  const text = query.trim();
  const [result, setResult] = useState({ text: '', cursor: '', ids: new Set<string>(), error: false });
  useEffect(() => {
    if (!text) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/knowledge/search?q=${encodeURIComponent(text)}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Search failed');
        const ids = await response.json() as string[];
        if (!controller.signal.aborted) setResult({ text, cursor, ids: new Set(ids), error: false });
      } catch { if (!controller.signal.aborted) setResult({ text, cursor, ids: new Set(), error: true }); }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text, cursor]);
  const current = result.text === text && result.cursor === cursor;
  return { ids: current ? result.ids : emptyIds, loading: Boolean(text) && !current, error: Boolean(text) && current && result.error };
}
