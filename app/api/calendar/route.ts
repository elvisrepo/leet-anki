import { NextResponse } from 'next/server';
import { todayInTz } from '@/lib/dates';
import { getCalendarPayload, getSettings } from '@/lib/queries';

export const dynamic = 'force-dynamic';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(request: Request) {
  const monthParam = new URL(request.url).searchParams.get('month') ?? '';
  if (!MONTH_RE.test(monthParam)) {
    return NextResponse.json({ error: 'month must be formatted as YYYY-MM' }, { status: 400 });
  }

  const appSettings = await getSettings();
  const today = todayInTz(appSettings.timezone);
  const [year, month] = monthParam.split('-').map(Number);

  return NextResponse.json(await getCalendarPayload(today, year, month));
}
