import { notFound } from 'next/navigation';
import { SolveWorkspace } from '@/components/solve-workspace';
import { getProblemCode, getProblemDescription, getProblemDetail } from '@/lib/queries';
import type { AttemptSnapshotSummary } from '@/lib/attempts';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Solve' };

export default async function SolvePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const detail = await getProblemDetail(slug);
  if (!detail || detail.track === 'design' || !detail.leetcodeUrl) notFound();

  const [description, code] = await Promise.all([
    getProblemDescription(detail.id),
    getProblemCode(detail.id),
  ]);
  const attempts: AttemptSnapshotSummary[] = detail.history.map((attempt) => ({
    id: attempt.id,
    studyDate: attempt.studyDate,
    attemptedAt: attempt.attemptedAt.toISOString(),
    outcome: attempt.outcome,
    hasCode: attempt.hasCode,
    hasScene: attempt.hasScene,
  }));

  return (
    <SolveWorkspace
      problemId={detail.id}
      slug={slug}
      title={detail.title}
      difficulty={detail.difficulty}
      topicName={detail.topicName}
      leetcodeUrl={detail.leetcodeUrl}
      initialScene={detail.boardScene}
      initialDescription={description}
      initialCode={code}
      attempts={attempts}
    />
  );
}
