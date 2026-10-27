import { notFound } from 'next/navigation';
import { BehavioralAttempt } from '@/components/behavioral/attempt';
import { getBehavioralAttempt, getBehavioralStory } from '@/lib/behavioral/queries';
import { getProblemCards } from '@/lib/queries';
import { openRecordingFile } from '@/lib/recording-storage';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Behavioral attempt review' };
export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const item = await getBehavioralAttempt(id); if (!item) notFound();
  const [cards, file, liveStory] = await Promise.all([getProblemCards(item.storySnapshot?.blocks.flatMap((b) => b.type === 'problem' ? [b.problemId] : []) || []), item.fileName ? openRecordingFile(item.fileName) : null, item.storyId ? getBehavioralStory(item.storyId) : null]);
  return <BehavioralAttempt attempt={{ ...item, storyId: liveStory ? item.storyId : null, hasAudio: !!file, createdAt: item.createdAt.toISOString() }} cards={cards} />;
}
