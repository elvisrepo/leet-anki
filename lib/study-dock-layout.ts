import { terminalPaneKind } from './terminal-panes';
import { validProjectPath } from './project-file-path.mjs';
import type { SerializedDockview } from 'dockview-react';
export const projectDiffModes = ['working', 'staged', 'untracked', 'conflict'] as const;
export type ProjectDiffMode = typeof projectDiffModes[number];
export type StudyPane = { kind: 'terminal'; sessionId: string } | { kind: 'herdr'; sessionId: string } | { kind: 'browser' } | { kind: 'source' } | { kind: 'notebook' } | { kind: 'cards' } | { kind: 'block'; blockId: string } | { kind: 'material'; resourceId: string } | { kind: 'files' } | { kind: 'file'; folderId: string; relativePath: string; line?: number; focusRequest?: number } | { kind: 'diff'; folderId: string; relativePath: string; mode: ProjectDiffMode };
export type StudyPaneDirection = 'left' | 'right' | 'below' | 'within';
export type StudyLayout = { version: 1; ownerId: string; layout: SerializedDockview };
export function paneId(pane: StudyPane) {
  switch (pane.kind) {
    case 'terminal': case 'herdr': return `${pane.kind}:${pane.sessionId}`;
    case 'block': return `block:${pane.blockId}`;
    case 'material': return `material:${pane.resourceId}`;
    case 'file': return `file:${pane.folderId}:${pane.relativePath}`;
    case 'diff': return `diff:${pane.mode}:${pane.folderId}:${pane.relativePath}`;
    default: return pane.kind;
  }
}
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
    if (panel.contentComponent !== 'study' || !pane || !['source', 'notebook', 'cards', 'block', 'material', 'browser', 'terminal', 'herdr', 'files', 'file', 'diff'].includes(pane.kind)) return null;
    if (pane.kind === 'block' && (typeof pane.blockId !== 'string' || !pane.blockId)) return null;
    if (pane.kind === 'material' && (typeof pane.resourceId !== 'string' || !pane.resourceId)) return null;
    if ((pane.kind === 'terminal' || pane.kind === 'herdr') && !terminalPaneKind(`${pane.kind}:${pane.sessionId}`)) return null;
    if ((pane.kind === 'file' || pane.kind === 'diff') && (typeof pane.folderId !== 'string' || !/^[a-f0-9-]{36}$/.test(pane.folderId) || !validProjectPath(pane.relativePath))) return null;
    if (pane.kind === 'file' && pane.line !== undefined && (!Number.isSafeInteger(pane.line) || pane.line < 1)) return null;
    if (pane.kind === 'diff' && !projectDiffModes.includes(pane.mode)) return null;
    if (id !== paneId(pane)) return null;
  }
  return saved as StudyLayout;
}
