import { terminalPaneKind } from './terminal-panes';
import type { SerializedDockview } from 'dockview-react';

export const DESIGN_PANES = { problem: 'Problem', framework: 'Framework', board: 'Drawing board', review: 'Review', browser: 'Browser' } as const;
export type DesignLayout = { version: 1; problemId: number; layout: SerializedDockview };
export function readDesignLayout(value: unknown, problemId: number): DesignLayout | null {
  if (!value || typeof value !== 'object' || JSON.stringify(value).length > 500_000) return null;
  const saved = value as Partial<DesignLayout>;
  if (saved.version !== 1 || saved.problemId !== problemId || !saved.layout || typeof saved.layout !== 'object') return null;
  const { panels, grid } = saved.layout;
  if (!panels || typeof panels !== 'object' || Array.isArray(panels) || !grid || typeof grid !== 'object' || Object.keys(panels).length > 128 || saved.layout.popoutGroups?.length) return null;
  for (const [id, panel] of Object.entries(panels)) if (!panel || typeof panel !== 'object' || (!Object.hasOwn(DESIGN_PANES, id) && !terminalPaneKind(id)) || panel.id !== id || panel.contentComponent !== 'design' || panel.params?.id !== id) return null;
  return saved as DesignLayout;
}
