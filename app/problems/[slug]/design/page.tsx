import { notFound } from 'next/navigation';
import { DesignWorkspace } from '@/components/design-workspace';
import type { DesignAttemptSummary } from '@/lib/attempts';
import { getProblemDetail } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Design practice' };

export default async function DesignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const detail = await getProblemDetail(slug);
  if (!detail || detail.track !== 'design') notFound();

  const attempts: DesignAttemptSummary[] = detail.history.map((attempt) => ({
    id: attempt.id,
    studyDate: attempt.studyDate,
    attemptedAt: attempt.attemptedAt.toISOString(),
    outcome: attempt.outcome,
    durationSeconds: attempt.durationSeconds,
    notes: attempt.notes,
    hasScene: attempt.hasScene,
    designReview: attempt.designReview,
  }));

  return (
    <DesignWorkspace
      problemId={detail.id}
      slug={slug}
      title={detail.title}
      difficulty={detail.difficulty}
      topicName={detail.topicName}
      description={detail.description}
      referenceImages={detail.referenceImages}
      initialScene={detail.boardScene}
      initialBoardVersion={detail.boardVersion}
      followUps={detail.interviewPrompts}
      attempts={attempts}
    />
  );
}
