import { cookies } from 'next/headers';
import { LIST_COOKIE, resolveProblemList } from '@/lib/problem-lists';
import { NextResponse } from 'next/server';
import { todayInTz } from '@/lib/dates';
import { getSettings, getTodayQueue } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const list = resolveProblemList(new URL(request.url).searchParams.get('list') ?? undefined, (await cookies()).get(LIST_COOKIE)?.value);
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const queue = await getTodayQueue(
    today,
    appSettings.dailyReviewCap,
    appSettings.dailyNewTarget,
    list,
  );

  return NextResponse.json({
    today,
    timezone: appSettings.timezone,
    dueCount: queue.dueCount,
    reviews: queue.reviews,
    newProblems: queue.newProblems,
  });
}
