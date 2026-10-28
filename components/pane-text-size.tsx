'use client';
import { useState, useSyncExternalStore } from 'react';
const MIN = 80, MAX = 200;
function subscribe(callback: () => void) { window.addEventListener('storage', callback); return () => window.removeEventListener('storage', callback); }
export function usePaneTextSize(key: string) {
  const stored = useSyncExternalStore(subscribe, () => { try { return window.localStorage.getItem(key); } catch { return null; } }, () => null);
  const [override, setOverride] = useState<number | null>(null);
  const parsed = Number(stored);
  const size = override ?? (stored !== null && Number.isFinite(parsed) ? Math.max(MIN, Math.min(MAX, parsed)) : 100);
  const change = (value: number) => { const next = Math.max(MIN, Math.min(MAX, value)); setOverride(next); try { window.localStorage.setItem(key, String(next)); } catch { /* Changes still work without persistent storage. */ } };
  return [size, change] as const;
}
export function PaneTextSizeControls({ pane, size, onChange }: { pane: 'left' | 'right'; size: number; onChange: (value: number) => void }) {
  const button = 'cursor-pointer px-1.5 py-1 text-[11px] leading-none text-slate-300 hover:bg-white/5 disabled:cursor-default disabled:opacity-35';
  return <span role="group" aria-label={`${pane === 'left' ? 'Left' : 'Right'} pane text size`} className="inline-flex shrink-0 items-center overflow-hidden rounded border border-panel-border">
    <button type="button" aria-label={`Decrease ${pane} pane text size`} title="Decrease text size" disabled={size <= MIN} onClick={() => onChange(size - 10)} className={button}>A−</button>
    <button type="button" aria-label={`Reset ${pane} pane text size to 100%`} title="Reset text size" onClick={() => onChange(100)} className="min-w-10 cursor-pointer border-x border-panel-border px-1.5 py-1 text-[10px] leading-none text-muted tabular-nums hover:bg-white/5">{size}%</button>
    <button type="button" aria-label={`Increase ${pane} pane text size`} title="Increase text size" disabled={size >= MAX} onClick={() => onChange(size + 10)} className={button}>A+</button>
  </span>;
}
