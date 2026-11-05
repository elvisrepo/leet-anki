'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlanningBoard, PlanningCommand } from '@/lib/planning/model';
export type PlanningPayload = { board: PlanningBoard; today: string };
export function usePlanning() {
  const [data, setData] = useState<PlanningPayload | null>(null), [error, setError] = useState(''), [loadError, setLoadError] = useState(''), [pending, setPending] = useState(false);
  const state = useRef<PlanningPayload | null>(null), busy = useRef(false), generation = useRef(0);
  const accept = useCallback((value: PlanningPayload) => { state.current = value; setData(value); }, []);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    const ticket = ++generation.current;
    try { const response = await fetch('/api/board', { cache: 'no-store' }); const next = await response.json(); if (!response.ok) throw new Error(next.error); if (!busy.current && ticket === generation.current) { accept(next); setLoadError(''); } }
    catch (error) { if (ticket === generation.current) setLoadError(error instanceof Error ? error.message : 'Could not load the board.'); }
  }, [accept]);
  useEffect(() => { const load = () => { void refresh(); }; load(); const poll = setInterval(load, 15000); window.addEventListener('focus', load); return () => { clearInterval(poll); window.removeEventListener('focus', load); }; }, [refresh]);
  const act = useCallback(async (command: PlanningCommand) => {
    if (busy.current || !state.current) return false;
    busy.current = true; generation.current++; setPending(true); setError('');
    try {
      const response = await fetch('/api/board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.current.board.revision, command }) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) { const latest = await fetch('/api/board', { cache: 'no-store' }); if (latest.ok) accept(await latest.json()); }
        throw new Error(result.error);
      }
      accept(result); return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save. Your draft is still here.'); return false; }
    finally { busy.current = false; setPending(false); }
  }, [accept]);
  return { data, error: error || loadError, pending, refresh, act };
}
