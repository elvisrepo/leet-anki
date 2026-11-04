import { terminalPaneKind } from './terminal-panes';
import type { SerializedDockview } from 'dockview-react';
export const NOTES_PANES = { explorer: 'Document explorer', editor: 'Note editor', graph: 'Knowledge graph', connections: 'Connections', outline: 'Outline', properties: 'Properties', related: 'Related notes', browser: 'Browser' } as const;
export function readNotesLayout(value: unknown): SerializedDockview | null {
  if (!value || typeof value !== 'object' || JSON.stringify(value).length > 500_000) return null;
  const saved = value as { version?: number; workspaceId?: string; layout?: SerializedDockview };
  if (saved.version !== 1 || saved.workspaceId !== 'notes' || !saved.layout || typeof saved.layout !== 'object') return null;
  const { panels, grid } = saved.layout;
  if (!panels || typeof panels !== 'object' || Array.isArray(panels) || !grid || typeof grid !== 'object' || Object.keys(panels).length > 128 || saved.layout.popoutGroups?.length) return null;
  for (const [id, panel] of Object.entries(panels)) if (!panel || typeof panel !== 'object' || (!Object.hasOwn(NOTES_PANES, id) && !terminalPaneKind(id)) || panel.id !== id || panel.contentComponent !== 'notes' || panel.params?.id !== id) return null;
  return saved.layout;
}
