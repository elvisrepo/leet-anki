'use client';
import Link from 'next/link';
import type { RecallCard } from '@/lib/recall';
import { recallSourceLinkLabel } from '@/lib/recall-source-label';
import { STUDY_VIDEO_SEEK, type StudyVideoSeek } from '@/lib/study-video-playback';
export function RecallSourceLink({ card, className, newTab = false }: { card: Pick<RecallCard, 'source' | 'sourceHref'>; className?: string; newTab?: boolean }) {
  if (!card.sourceHref) return null;
  return <Link href={card.sourceHref} className={className} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer' : undefined} onClick={(event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const { studyUnitId, seconds, videoId } = card.source;
    if (!studyUnitId || seconds === null) return;
    // A matching, mounted player accepts the request synchronously. Other
    // materials and Review keep their normal navigation behavior.
    const request = new CustomEvent<StudyVideoSeek>(STUDY_VIDEO_SEEK, { cancelable: true, detail: { unitId: studyUnitId, seconds, videoId: videoId ?? undefined } });
    if (!window.dispatchEvent(request)) event.preventDefault();
  }}>{recallSourceLinkLabel(card.source)}</Link>;
}
