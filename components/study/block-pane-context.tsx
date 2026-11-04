'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useStudyDock } from './dock-context';
import { blockLabel } from '@/lib/study-notebook';
import type { JournalBlock } from '@/lib/journal';
type Layout = { blockId: string | null; focusId: string | null; sourceWidth: number; sideWidth: number };
const initial: Layout = { blockId: null, focusId: null, sourceWidth: 65, sideWidth: 30 };
export function canDock(block: JournalBlock) { return ['text', 'code', 'board'].includes(block.type); }
interface BlockPane extends Layout { blocks: JournalBlock[]; dock: (id: string | null) => void; focus: (id: string | null) => void; sourceResize: (width: number) => void; sideResize: (width: number) => void }
const SlotContext = createContext<RefObject<HTMLDivElement | null> | null>(null);
export const useBlockPaneSlot = () => useContext(SlotContext);
const Context = createContext<BlockPane | null>(null);
export const useBlockPane = () => useContext(Context);
export function StudyBlockPaneProvider({ ownerId, blocks, children }: { ownerId: string; blocks: JournalBlock[]; children: ReactNode }) {
  const [layout, setLayout] = useState<Layout>(initial), [loaded, setLoaded] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null), currentBlocksRef = useRef(blocks);
  useEffect(() => { currentBlocksRef.current = blocks; }, [blocks]);
  const key = `study-block-layout:${ownerId}`;
  useEffect(() => { const frame = requestAnimationFrame(() => {
    let value = initial;
    try { const saved = JSON.parse(localStorage.getItem(key) || 'null'); if (saved && typeof saved === 'object') value = { blockId: typeof saved.blockId === 'string' ? saved.blockId : null, focusId: typeof saved.focusId === 'string' ? saved.focusId : null, sourceWidth: typeof saved.sourceWidth === 'number' && Number.isFinite(saved.sourceWidth) ? Math.max(25, Math.min(75, saved.sourceWidth)) : 65, sideWidth: typeof saved.sideWidth === 'number' && Number.isFinite(saved.sideWidth) ? Math.max(20, Math.min(50, saved.sideWidth)) : 30 }; } catch {}
    if (!currentBlocksRef.current.some(block => block.id === value.blockId && canDock(block))) value = { ...value, blockId: null };
    if (!currentBlocksRef.current.some(block => block.id === value.focusId) || value.focusId === value.blockId) value = { ...value, focusId: null };
    setLayout(value); setLoaded(true);
  }); return () => cancelAnimationFrame(frame); }, [key]);
  const blockId = blocks.some(block => block.id === layout.blockId && canDock(block)) ? layout.blockId : null;
  const focusId = blocks.some(block => block.id === layout.focusId) && layout.focusId !== blockId ? layout.focusId : null;
  useEffect(() => { if (loaded) try { localStorage.setItem(key, JSON.stringify({ ...layout, blockId, focusId })); } catch {} }, [loaded, key, layout, blockId, focusId]);
  return <SlotContext value={slotRef}><Context value={{ ...layout, blockId, focusId, blocks,
    dock: id => setLayout(before => ({ ...before, blockId: id, focusId: before.focusId === id ? null : before.focusId })),
    focus: id => setLayout(before => ({ ...before, focusId: id === before.blockId ? null : id })),
    sourceResize: width => setLayout(before => ({ ...before, sourceWidth: Math.max(25, Math.min(75, width)) })),
    sideResize: width => setLayout(before => ({ ...before, sideWidth: Math.max(20, Math.min(50, width)) })),
  }}>{children}</Context></SlotContext>;
}
export function BlockPaneControls() {
  const workspace = useStudyDock();
  const pane = useBlockPane(); if (!pane || workspace?.enabled) return null;
  return <div className="flex flex-wrap items-center gap-2 border-b border-panel-border px-4 py-2 text-xs">
    <label className="flex min-w-0 flex-1 items-center gap-2 text-muted">Notebook view<select aria-label="Notebook block view" className="min-w-0 flex-1 rounded border border-panel-border bg-panel p-1 text-slate-200" value={pane.focusId ?? ''} onChange={event => pane.focus(event.target.value || null)}><option value="">All blocks</option>{pane.blocks.filter(block => block.id !== pane.blockId).map((block, index) => <option key={block.id} value={block.id}>{index + 1}. {blockLabel(block)}</option>)}</select></label>
    {!pane.blockId && <select aria-label="Open block in side pane" className="max-w-48 rounded border border-panel-border bg-panel p-1 text-accent" value="" onChange={event => { if (workspace?.enabled && event.target.value) workspace.open({ kind: 'block', blockId: event.target.value }); else pane.dock(event.target.value || null); }}><option value="">＋ Block pane</option>{pane.blocks.filter(canDock).map((block, index) => <option key={block.id} value={block.id}>{index + 1}. {blockLabel(block)}</option>)}</select>}
  </div>;
}
