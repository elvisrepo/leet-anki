import { RecallReview } from '@/components/recall/review';
import { MistakeReviewQueue } from '@/components/mistakes';
import Link from 'next/link';
import { ReviewSession, type ReviewItem } from '@/components/review-session';
import { PracticeNav } from '@/components/practice-nav';
import { Card, EmptyState } from '@/components/ui';
import { relativeDayLabel, todayInTz } from '@/lib/dates';
import { getRandomQueue, getSettings, getTodayQueue } from '@/lib/queries';
import { getReadyRecallCount } from '@/lib/recall-storage';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Problem reviews' };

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
  const readyCards = items.length === 0 ? await getReadyRecallCount() : 0;

  return (
    <div className="space-y-6">
      <PracticeNav active="review" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Problem reviews</h1>
          <p className="mt-1 text-sm text-muted">Practice a problem, then rate how you solved it to schedule your next review.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {random ? (
            <Link href="/review" className="rounded-lg border border-panel-border px-3 py-2 text-sm text-muted hover:border-accent hover:text-white">
              ← Back to scheduled reviews
            </Link>
          ) : (
            <Link
              href="/review?mode=random"
              className="rounded-lg border border-panel-border px-3 py-2 text-sm text-muted hover:border-accent hover:text-white"
              title="Practice random already-seen problems, due dates ignored"
            >
              Random practice →
            </Link>
          )}
        </div>
      </div>

      <ReviewSession
        key={random ? 'random' : 'due'}
        items={items}
        mode={random ? 'random' : 'due'}
        emptyState={items.length === 0 ? (
          <div className="space-y-4">
            <Card>
              <EmptyState>
                {random
                  ? 'Log a problem attempt to start random practice.'
                  : 'No problem reviews due right now.'}
              </EmptyState>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href={readyCards ? '/cards?view=study' : '/problems'}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-[#7a6bf0]"
                >
                  {readyCards ? `Study ${readyCards} ${readyCards === 1 ? 'card' : 'cards'}` : 'Browse problems'}
                </Link>
                <Link
                  href={readyCards ? '/problems' : '/'}
                  className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200 hover:border-slate-500"
                >
                  {readyCards ? 'Browse problems' : 'Back to Today'}
                </Link>
              </div>
            </Card>
          </div>
        ) : null}
      />
      <section aria-label="More review tools" className="space-y-3 border-t border-panel-border pt-5">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted">More ways to review</h2>
        {readyCards === 0 && <RecallReview />}
        <MistakeReviewQueue />
      </section>
    </div>
  );
}
