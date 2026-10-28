import { RecallReview } from '@/components/recall/review';
import { MistakeReviewQueue } from '@/components/mistakes';
import Link from 'next/link';
import { ReviewSession, type ReviewItem } from '@/components/review-session';
import { PracticeNav } from '@/components/practice-nav';
import { Card, EmptyState } from '@/components/ui';
import { relativeDayLabel, todayInTz } from '@/lib/dates';
import { getRandomQueue, getSettings, getTodayQueue } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Review' };

const RANDOM_COUNT = 8;

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const rawMode = Array.isArray(sp.mode) ? sp.mode[0] : sp.mode;
  const random = rawMode === 'random';

  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const queue = random
    ? { reviews: await getRandomQueue(RANDOM_COUNT), newProblems: [], dueCount: 0 }
    : await getTodayQueue(today, appSettings.dailyReviewCap, appSettings.dailyNewTarget);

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
    dueLabel: p.nextReviewDate ? relativeDayLabel(p.nextReviewDate, today) : '—',
    successStreak: p.successStreak,
  }));

  return (
    <div className="space-y-4">
      <PracticeNav active="review" />
      <RecallReview />
      <MistakeReviewQueue />
      <div className="flex justify-end">
        {random ? (
          <Link href="/review" className="text-xs text-muted hover:text-slate-200">
            ← Back to the due queue
          </Link>
        ) : (
          <Link
            href="/review?mode=random"
            className="text-xs text-muted hover:text-slate-200"
            title="Practice random already-seen problems, due dates ignored"
          >
            Random review ({RANDOM_COUNT}) →
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-white">Review session</h1>
          <Card>
            <EmptyState>
              {random
                ? 'No attempted problems yet — log a few attempts first.'
                : `Nothing is due right now. ${
                    queue.newProblems.length > 0
                      ? 'Pick up a new problem from the dashboard instead.'
                      : 'Come back tomorrow.'
                  }`}
            </EmptyState>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-[#7a6bf0]"
              >
                Back to dashboard
              </Link>
              <Link
                href="/problems"
                className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200 hover:border-slate-500"
              >
                Browse problems
              </Link>
            </div>
          </Card>
        </div>
      ) : (
        <ReviewSession items={items} mode={random ? 'random' : 'due'} />
      )}
    </div>
  );
}
