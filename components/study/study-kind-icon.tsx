import type { StudyKind } from '@/lib/study';
export const STUDY_SOURCE_LABELS: Record<StudyKind, string> = { topic: 'Topic', pdf: 'PDF', youtube: 'YouTube', external: 'Web', google_docs: 'Doc', google_sheets: 'Sheet' };
export function StudyKindIcon({ kind, className = '' }: { kind: StudyKind; className?: string }) {
  const colors = { topic: '#a79bfb', pdf: '#f2a65e', youtube: '#f47f7f', external: '#5fcae0', google_docs: '#82b2ff', google_sheets: '#70d69c' };
  return <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: colors[kind], flexShrink: 0 }}>
    {kind === 'youtube' ? <><rect x="3" y="5" width="18" height="14" rx="4" /><path d="m10 9 5 3-5 3z" /></> : kind === 'external' ? <><path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1" /><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1" /></> : kind === 'pdf' || kind === 'topic' ? <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /></> : <><path d="M7 3h7l4 4v14H7zM14 3v4h4" />{kind === 'google_sheets' ? <path d="M9 11h7v7H9zM9 14.5h7M12.5 11v7" /> : <path d="M10 12h5M10 16h5" />}</>}
  </svg>;
}
