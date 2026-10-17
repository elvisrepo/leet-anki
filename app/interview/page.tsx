import { redirect } from 'next/navigation';
import { Card, EmptyState } from '@/components/ui';
import { InterviewSession } from '@/components/interview-session';
import { getInterviewCandidate, getInterviewProblem } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Mock interview' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function InterviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const slug = first(sp.p);
  const exclude = first(sp.x);

  // The pinned slug keeps the problem stable across server revalidations
  // (logging an attempt revalidates the layout); a bare /interview re-picks.
  const problem = slug
    ? await getInterviewProblem(slug)
    : await getInterviewCandidate(exclude);
  if (problem && problem.slug !== slug) {
    redirect(`/interview?p=${problem.slug}`);
  }

  if (!problem) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-xl font-semibold text-white">Mock interview</h1>
        <Card>
          <EmptyState>Nothing to practice — every problem is mastered.</EmptyState>
        </Card>
      </div>
    );
  }

  return <InterviewSession key={problem.slug} problem={problem} />;
}
