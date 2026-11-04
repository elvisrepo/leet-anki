import { terminalPaneKind } from './terminal-panes';
import type { SerializedDockview } from 'dockview-react';
export type StudyPane = { kind: 'terminal'; sessionId: string } | { kind: 'herdr'; sessionId: string } | { kind: 'browser' } | { kind: 'source' } | { kind: 'notebook' } | { kind: 'cards' } | { kind: 'block'; blockId: string } | { kind: 'material'; resourceId: string };
export type StudyLayout = { version: 1; ownerId: string; layout: SerializedDockview };
export const paneId = (pane: StudyPane) => pane.kind === 'terminal' || pane.kind === 'herdr' ? `${pane.kind}:${pane.sessionId}` : pane.kind === 'block' ? `block:${pane.blockId}` : pane.kind === 'material' ? `material:${pane.resourceId}` : pane.kind;
export function readStudyLayout(value: unknown, ownerId: string): StudyLayout | null {
  if (!value || typeof value !== 'object' || JSON.stringify(value).length > 2_000_000) return null;
  const saved = value as Partial<StudyLayout>;
  if (saved.version !== 1 || saved.ownerId !== ownerId || !saved.layout || typeof saved.layout !== 'object') return null;
  const { panels, grid } = saved.layout;
  if (!panels || typeof panels !== 'object' || Array.isArray(panels) || !grid || typeof grid !== 'object' || Object.keys(panels).length > 256) return null;
  // Layouts reference existing content only; never deserialize arbitrary components or popout windows.
  if (saved.layout.popoutGroups?.length) return null;
  for (const [id, panel] of Object.entries(panels)) {
    const pane = panel.params as StudyPane | undefined;
    if (panel.contentComponent !== 'study' || !pane || !['source', 'notebook', 'cards', 'block', 'material', 'browser', 'terminal', 'herdr'].includes(pane.kind)) return null;
    if (pane.kind === 'block' && (typeof pane.blockId !== 'string' || !pane.blockId)) return null;
    if (pane.kind === 'material' && (typeof pane.resourceId !== 'string' || !pane.resourceId)) return null;
    if ((pane.kind === 'terminal' || pane.kind === 'herdr') && !terminalPaneKind(`${pane.kind}:${pane.sessionId}`)) return null;
    if (id !== paneId(pane)) return null;
  }
  return saved as StudyLayout;
}
