import { NextResponse } from 'next/server';
import { todayInTz } from '@/lib/dates';
import { getSettings, getTodayQueue } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const queue = await getTodayQueue(
    today,
    appSettings.dailyReviewCap,
    appSettings.dailyNewTarget,
  );

  return NextResponse.json({
    today,
    timezone: appSettings.timezone,
    dueCount: queue.dueCount,
    reviews: queue.reviews,
    newProblems: queue.newProblems,
  });
}
