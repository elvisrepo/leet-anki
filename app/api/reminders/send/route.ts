import { NextResponse } from 'next/server';
import { runReminder } from '@/lib/reminders';

export const dynamic = 'force-dynamic';

async function handle(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get('authorization');
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }

  const url = new URL(request.url);
  const force = url.searchParams.get('force') === '1';

  try {
    const result = await runReminder({ force });
    if (!result.sent && result.reason === 'missing-api-key') {
      return NextResponse.json({ error: 'RESEND_API_KEY is not configured' }, { status: 503 });
    }
    if (!result.sent && result.reason === 'missing-recipient') {
      return NextResponse.json({ error: 'REMINDER_TO_EMAIL is not configured' }, { status: 503 });
    }
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  return handle(request);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handle(request);
}
