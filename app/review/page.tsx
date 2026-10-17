import Link from 'next/link';
import { ReviewSession, type ReviewItem } from '@/components/review-session';
import { Card, EmptyState } from '@/components/ui';
import { relativeDayLabel, todayInTz } from '@/lib/dates';
import { getSettings, getTodayQueue } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Review' };

export default async function ReviewPage() {
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const queue = await getTodayQueue(
    today,
    appSettings.dailyReviewCap,
    appSettings.dailyNewTarget,
  );

  const items: ReviewItem[] = queue.reviews.map((p) => ({
    problemId: p.problemId,
    slug: p.slug,
    title: p.title,
    difficulty: p.difficulty,
    topicName: p.topicName,
    leetcodeUrl: p.leetcodeUrl,
    neetcodeUrl: p.neetcodeUrl,
    isPremium: p.isPremium,
    patternTags: p.patternTags,
    dueLabel: relativeDayLabel(p.nextReviewDate, today),
    successStreak: p.successStreak,
  }));

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-xl font-semibold text-white">Review session</h1>
        <Card>
          <EmptyState>
            Nothing is due right now.{' '}
            {queue.newProblems.length > 0
              ? 'Pick up a new problem from the dashboard instead.'
              : 'Come back tomorrow.'}
          </EmptyState>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-[#7a6bf0]"
            >
              Back to dashboard
            </Link>
            <Link
              href="/interview"
              className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200 hover:border-slate-500"
            >
              Run a mock interview
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <ReviewSession items={items} />;
}
