import { notFound } from 'next/navigation';
import { SolveWorkspace } from '@/components/solve-workspace';
import { getProblemCode, getProblemDescription, getProblemDetail, getSolutionNotes, getProblemCards } from '@/lib/queries';
import type { AttemptSnapshotSummary } from '@/lib/attempts';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Solve' };

export default async function SolvePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const tab = (await searchParams).tab;
  const detail = await getProblemDetail(slug);
  if (!detail || detail.track === 'design' || !detail.leetcodeUrl) notFound();

  const [description, code, solution] = await Promise.all([
    getProblemDescription(detail.id),
    getProblemCode(detail.id),
    getSolutionNotes(detail.id),
  ]);
  const solutionCards = await getProblemCards(solution.flatMap((block) => block.type === 'problem' ? [block.problemId] : []));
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
      key={detail.id}
      initialTab={tab === 'solution' ? 'solution' : 'description'}
      problemId={detail.id}
      slug={slug}
      title={detail.title}
      difficulty={detail.difficulty}
      topicName={detail.topicName}
      patternTags={detail.patternTags}
      leetcodeUrl={detail.leetcodeUrl}
      initialSolution={solution}
      solutionCards={solutionCards}
      initialScene={detail.boardScene}
      initialBoardVersion={detail.boardVersion}
      initialDescription={description}
      initialCode={code}
      initialNotes={{ keyInsight: detail.keyInsight ?? '', commonMistake: detail.commonMistake ?? '', notes: detail.notes ?? '', notesFormat: detail.notesFormat ?? 'plain' }}
      attempts={attempts}
    />
  );
}
