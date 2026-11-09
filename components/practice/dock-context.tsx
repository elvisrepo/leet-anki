'use client';
import { useEffect, useMemo, type ReactNode } from 'react';
import { DockLayoutProvider, DockPaneSurface, useWorkspaceDock } from '../workspace/dock-context';
import { PRACTICE_PANES, readPracticeLayout } from '@/lib/practice-dock-layout';
import { PracticeStudyReference } from './study-reference';
export const usePracticeDock = useWorkspaceDock;
export const PracticePaneSurface = DockPaneSurface;
function SearchBridge() {
  const dock = useWorkspaceDock();
  useEffect(() => {
    const code = () => dock.open('code');
    const solution = () => { if (new URLSearchParams(location.search).get('tab') === 'solution') dock.open('solution'); };
    window.addEventListener('global-search-open-code', code); window.addEventListener('global-search-open-block', solution);
    return () => { window.removeEventListener('global-search-open-code', code); window.removeEventListener('global-search-open-block', solution); };
  });
  return null;
}
export function PracticeDockProvider({ problemId, children }: { problemId: number; children: ReactNode }) {
  const config = useMemo(() => ({ namespace: 'practice', ownerId: String(problemId), paneTitles: PRACTICE_PANES, defaults: ['problem', 'board', 'code'], read: (value: unknown) => readPracticeLayout(value, problemId)?.layout ?? null, serialize: (layout: import('dockview-react').SerializedDockview) => ({ version: 1, problemId, layout }) }), [problemId]);
  return <DockLayoutProvider config={config}><SearchBridge />{children}<PracticeStudyReference problemId={problemId} /></DockLayoutProvider>;
}
