import { terminalPaneKind } from './terminal-panes';
import type { SerializedDockview } from 'dockview-react';
export const PRACTICE_PANES = { problem: 'Problem information', board: 'Drawing board', code: 'Python code', solution: 'My solution', notes: 'Problem notes', reference: 'Study reference', browser: 'Browser' } as const;
export type PracticePane = keyof typeof PRACTICE_PANES;
export type PracticeLayout = { version: 1; problemId: number; layout: SerializedDockview };
export function readPracticeLayout(value: unknown, problemId: number): PracticeLayout | null {
  if (!value || typeof value !== 'object' || JSON.stringify(value).length > 500_000) return null;
  const saved = value as Partial<PracticeLayout>;
  if (saved.version !== 1 || saved.problemId !== problemId || !saved.layout || typeof saved.layout !== 'object') return null;
  const { panels, grid } = saved.layout;
  if (!panels || typeof panels !== 'object' || Array.isArray(panels) || !grid || typeof grid !== 'object' || Object.keys(panels).length > 128 || saved.layout.popoutGroups?.length) return null;
  for (const [id, panel] of Object.entries(panels)) if (!panel || typeof panel !== 'object' || (!Object.hasOwn(PRACTICE_PANES, id) && !terminalPaneKind(id)) || panel.id !== id || panel.contentComponent !== 'practice' || panel.params?.id !== id) return null;
  return saved as PracticeLayout;
}
