'use client';
import { useMemo, type ReactNode } from 'react';
import { DockLayoutProvider } from './workspace/dock-context';
import { DESIGN_PANES, readDesignLayout } from '@/lib/design-dock-layout';

export function DesignDockProvider({ problemId, children }: { problemId: number; children: ReactNode }) {
  const config = useMemo(() => ({
    namespace: 'design', ownerId: String(problemId), paneTitles: DESIGN_PANES,
    defaults: ['problem', 'board', 'review'], tabs: { framework: 'problem' }, widths: { problem: 360, review: 380 },
    read: (value: unknown) => readDesignLayout(value, problemId)?.layout ?? null,
    serialize: (layout: import('dockview-react').SerializedDockview) => ({ version: 1, problemId, layout }),
  }), [problemId]);
  return <DockLayoutProvider config={config}>{children}</DockLayoutProvider>;
}
