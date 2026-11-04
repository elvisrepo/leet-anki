'use client';
import type { ReactNode } from 'react';
import { DockLayoutProvider, type DockLayoutConfig } from '../workspace/dock-context';
import { NOTES_PANES, readNotesLayout } from '@/lib/notes-dock-layout';
const config: DockLayoutConfig = { namespace: 'notes', ownerId: 'workspace', paneTitles: NOTES_PANES, defaults: ['explorer', 'editor', 'graph'], widths: { explorer: 240, graph: 420 }, read: readNotesLayout, serialize: layout => ({ version: 1, workspaceId: 'notes', layout }) };
export function NotesDockProvider({ children }: { children: ReactNode }) { return <DockLayoutProvider config={config}>{children}</DockLayoutProvider>; }
